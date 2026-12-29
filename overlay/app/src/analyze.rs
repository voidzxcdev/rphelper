use crate::kb::{self, ArticleCard};
use anyhow::{anyhow, Result};
use serde::Deserialize;

#[derive(Clone, Debug)]
pub struct Charge {
    pub number: String,
    pub title: String,
    pub kind: String,
    pub sanction: String,
    pub reason: String,
    pub confidence: String,
}

#[derive(Clone, Debug)]
pub struct Related {
    pub number: String,
    pub relation: String,
    pub why: String,
}

#[derive(Clone, Debug)]
pub struct Analysis {
    pub mode: String,
    pub summary: String,
    pub charges: Vec<Charge>,
    pub related: Vec<Related>,
    pub procedure: Vec<(String, String)>,
    pub missing: Vec<String>,
    pub caution: String,
}

#[derive(Deserialize)]
struct ModelReply {
    summary: Option<String>,
    charges: Option<Vec<ModelCharge>>,
    related: Option<Vec<ModelRelated>>,
    missing_facts: Option<Vec<String>>,
    #[serde(rename = "missingFacts")]
    missing_facts_camel: Option<Vec<String>>,
    caution: Option<String>,
}

#[derive(Deserialize)]
struct ModelCharge {
    number: Option<String>,
    reason: Option<String>,
    confidence: Option<String>,
}

#[derive(Deserialize)]
struct ModelRelated {
    number: Option<String>,
    relation: Option<String>,
    why: Option<String>,
}

pub fn analyze(transcript: &str, model: Option<&crate::llm::LocalModel>) -> Result<Analysis> {
    let clean = transcript.trim();
    if clean.chars().count() < 12 {
        return Err(anyhow!("Слишком короткая запись"));
    }
    let retrieved = kb::retrieve(clean)?;
    let mut analysis = fallback(clean, &retrieved.candidates, &retrieved.rules);
    let Some(model) = model else {
        return Ok(analysis);
    };
    if retrieved.candidates.is_empty() {
        return Ok(analysis);
    }

    let prompt = build_prompt(clean, &retrieved.candidates, &retrieved.rules);
    let raw = model.complete(&prompt)?;
    let Some(parsed) = extract_json(&raw) else {
        analysis.summary = "Модель ответила неразборчиво. Показан поиск по базе.".into();
        return Ok(analysis);
    };

    let mut charges = Vec::new();
    for row in parsed.charges.unwrap_or_default() {
        let Some(number) = row.number else { continue };
        let Some(card) = retrieved.candidates.iter().find(|card| card.number == number) else {
            continue;
        };
        if charges.iter().any(|charge: &Charge| charge.number == number) {
            continue;
        }
        charges.push(charge_from(card, row.reason.unwrap_or_default(), row.confidence));
    }

    let weight_known = regex::Regex::new(r"\d+\s*(?:г|гр|грамм)").unwrap().is_match(clean);
    if !weight_known {
        let before = charges.len();
        charges.retain(|charge| charge.number != "13.2" && charge.number != "13.2.1");
        if charges.len() != before {
            analysis
                .missing
                .push("Вес наркотика в записи не назван, поэтому статья по граммам не выбрана.".into());
        }
    }

    let officer = regex::Regex::new(r"(ударил|толкнул|напал).{0,40}(сотрудник|напарник|коп|офицер|полиц)")
        .unwrap()
        .is_match(&kb::normalize(clean));
    if officer {
        if let Some(index) = charges.iter().position(|charge| charge.number == "6.1") {
            if let Some(card) = retrieved.candidates.iter().find(|card| card.number == "17.2") {
                if !charges.iter().any(|charge| charge.number == "17.2") {
                    charges[index] = charge_from(
                        card,
                        "Насилие было против сотрудника, поэтому статья 17.2, а не 6.1.".into(),
                        Some("высокая".into()),
                    );
                } else {
                    charges.remove(index);
                }
            }
        }
    }

    let mut related = Vec::new();
    for row in parsed.related.unwrap_or_default() {
        let Some(number) = row.number else { continue };
        if related.iter().any(|item: &Related| item.number == number) {
            continue;
        }
        related.push(Related {
            number,
            relation: row.relation.unwrap_or_else(|| "связанная норма".into()),
            why: row.why.unwrap_or_default(),
        });
    }
    if charges.len() >= 2 && !related.iter().any(|item| item.number == "1.3") {
        related.insert(
            0,
            Related {
                number: "1.3".into(),
                relation: "совокупность".into(),
                why: "Выбрано несколько статей.".into(),
            },
        );
    }
    if !charges.is_empty() && !related.iter().any(|item| item.number == "1.5") {
        related.push(Related {
            number: "1.5".into(),
            relation: "запрет двойной квалификации".into(),
            why: "Одно деяние нельзя закрыть двумя статьями.".into(),
        });
    }

    let mut missing = parsed
        .missing_facts
        .or(parsed.missing_facts_camel)
        .unwrap_or_default();
    missing.extend(analysis.missing);

    Ok(Analysis {
        mode: "model".into(),
        summary: parsed
            .summary
            .unwrap_or_else(|| "Модель разобрала запись по базе Rockford.".into()),
        charges: if charges.is_empty() { analysis.charges } else { charges },
        related: if related.is_empty() { analysis.related } else { related },
        procedure: kb::procedure_checks(clean),
        missing,
        caution: parsed.caution.unwrap_or_else(|| {
            "Подсказка по законодательству Rockford. Решение о статьях принимает сотрудник.".into()
        }),
    })
}

fn fallback(transcript: &str, candidates: &[ArticleCard], rules: &[ArticleCard]) -> Analysis {
    let charges = candidates
        .iter()
        .take(6)
        .map(|card| {
            charge_from(
                card,
                "Статья найдена по словам записи. Модель ещё не сверяла состав.".into(),
                Some("средняя".into()),
            )
        })
        .collect();
    let related = rules
        .iter()
        .filter(|card| ["1.3", "1.5", "4.4"].contains(&card.number.as_str()))
        .map(|card| Related {
            number: card.number.clone(),
            relation: "общее правило".into(),
            why: card.title.clone(),
        })
        .collect();
    Analysis {
        mode: "search".into(),
        summary: if candidates.is_empty() {
            "По записи не нашлось явных статей.".into()
        } else {
            "Показан поиск по базе. Для точного состава нужна локальная модель.".into()
        },
        charges,
        related,
        procedure: kb::procedure_checks(transcript),
        missing: Vec::new(),
        caution: "Решение о статьях принимает сотрудник.".into(),
    }
}

fn charge_from(card: &ArticleCard, reason: String, confidence: Option<String>) -> Charge {
    Charge {
        number: card.number.clone(),
        title: card.title.clone(),
        kind: card.kind.clone(),
        sanction: card.sanction.clone(),
        reason,
        confidence: confidence.unwrap_or_else(|| "средняя".into()),
    }
}

fn build_prompt(transcript: &str, candidates: &[ArticleCard], rules: &[ArticleCard]) -> String {
    let pack = |cards: &[ArticleCard], limit: usize| {
        cards
            .iter()
            .map(|card| {
                let text: String = card.text.chars().take(limit).collect();
                format!("ст. {} [{}] {}", card.number, card.kind, text)
            })
            .collect::<Vec<_>>()
            .join("\n")
    };
    let rules: Vec<_> = rules
        .iter()
        .filter(|card| ["1.3", "1.4", "1.5", "4.4"].contains(&card.number.as_str()))
        .cloned()
        .collect();
    format!(
        "Ты помощник сотрудника Rockford RP. Выбери статьи только из списка. Можно несколько статей за разные деяния. Одно деяние нельзя ставить по двум статьям. Насилие против сотрудника — 17.2, не 6.1. Маска — 13.4. Если вес наркотика не назван, не выбирай статью по граммам. Не рассуждай и не пиши блок think. Сразу верни JSON.\n\nРасшифровка:\n{}\n\nКандидаты:\n{}\n\nНормы:\n{}\n\nФормат: {{\"summary\":\"одно предложение\",\"charges\":[{{\"number\":\"12.8\",\"reason\":\"до 15 слов\",\"confidence\":\"высокая\"}}],\"related\":[{{\"number\":\"1.3\",\"relation\":\"совокупность\",\"why\":\"коротко\"}}],\"missingFacts\":[],\"caution\":\"коротко\"}}",
        transcript.chars().take(1800).collect::<String>(),
        pack(&candidates.iter().take(8).cloned().collect::<Vec<_>>(), 320),
        pack(&rules, 180),
    )
}

fn extract_json(text: &str) -> Option<ModelReply> {
    let text = text.split("</think>").last().unwrap_or(text);
    let start = text.find('{')?;
    let end = text.rfind('}')?;
    serde_json::from_str(&text[start..=end]).ok()
}
