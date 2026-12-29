use anyhow::{anyhow, Result};
use regex::Regex;
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

const UK: &str = "ugolovno-administrativnyi-kodeks";
const RULES: &[&str] = &["1.2", "1.3", "1.4", "1.5", "2.4", "2.7", "4.2", "4.4", "4.8", "5.7"];

#[derive(Clone, Debug)]
pub struct ArticleCard {
    pub number: String,
    pub title: String,
    pub kind: String,
    pub sanction: String,
    pub text: String,
}

#[derive(Deserialize)]
struct Database {
    documents: Vec<Document>,
}

#[derive(Deserialize)]
struct Document {
    slug: String,
    articles: Vec<Article>,
}

#[derive(Deserialize)]
struct Article {
    number: Option<String>,
    text: String,
}

pub struct KnowledgeBase {
    pub charges: Vec<ArticleCard>,
    pub rules: Vec<ArticleCard>,
}

static KB: OnceLock<KnowledgeBase> = OnceLock::new();

pub fn knowledge() -> Result<&'static KnowledgeBase> {
    if let Some(kb) = KB.get() {
        return Ok(kb);
    }
    let path = crate::paths::legislation_path()
        .ok_or_else(|| anyhow!("Не найден файл data/legislation.json"))?;
    let raw = std::fs::read_to_string(path)?;
    let db: Database = serde_json::from_str(&raw)?;
    let uk = db
        .documents
        .iter()
        .find(|doc| doc.slug == UK)
        .ok_or_else(|| anyhow!("В базе нет уголовно-административного кодекса"))?;

    let mut charges = Vec::new();
    let mut rules = Vec::new();
    for article in &uk.articles {
        let Some(number) = &article.number else { continue };
        let card = to_card(number, &article.text);
        if card.kind == "норма" {
            if RULES.contains(&number.as_str()) {
                rules.push(card);
            }
        } else {
            charges.push(card);
        }
    }
    let _ = KB.set(KnowledgeBase { charges, rules });
    KB.get().ok_or_else(|| anyhow!("База законов не загрузилась"))
}

fn to_card(number: &str, text: &str) -> ArticleCard {
    let disposition = text.split("Комментарий законодателя").next().unwrap_or(text);
    ArticleCard {
        number: number.to_string(),
        title: title_of(number, disposition),
        kind: kind_of(disposition),
        sanction: sanction_of(disposition),
        text: disposition.split_whitespace().collect::<Vec<_>>().join(" "),
    }
}

fn kind_of(text: &str) -> String {
    let head: String = text.chars().take(80).collect();
    if head.contains("[У]") {
        "уголовная".into()
    } else if head.contains("[А]") || head.contains("[A]") {
        "административная".into()
    } else {
        "норма".into()
    }
}

fn title_of(number: &str, text: &str) -> String {
    let compact = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let stripped = compact
        .trim_start_matches(number)
        .trim_start_matches('.')
        .replace("[У]", "")
        .replace("[А]", "")
        .replace("[A]", "")
        .replace('*', "");
    let cleaned = stripped.trim().trim_start_matches('.').trim();
    let sentence = cleaned.split(". ").next().unwrap_or(cleaned);
    sentence.chars().take(180).collect()
}

fn sanction_of(text: &str) -> String {
    let compact = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let re = Regex::new(r"(?i)((?:от\s+\d+\s+до\s+\d+|до\s+\d+)\s+(?:лет|суток)(?:\s+лишения свободы|\s+ограничения свободы)?|штраф(?:\s+до)?\s*[\d.\s]*\$?)").unwrap();
    re.find(&compact)
        .map(|m| m.as_str().trim().to_string())
        .unwrap_or_default()
}

pub fn normalize(value: &str) -> String {
    value.to_lowercase().replace('ё', "е")
}

pub struct Retrieved {
    pub candidates: Vec<ArticleCard>,
    pub rules: Vec<ArticleCard>,
}

pub fn retrieve(transcript: &str) -> Result<Retrieved> {
    let kb = knowledge()?;
    let haystack = normalize(transcript);
    let query = tokens(transcript);
    let mut freq: HashMap<String, usize> = HashMap::new();
    for card in &kb.charges {
        let unique: HashSet<_> = tokens(&format!("{} {}", card.title, card.text)).into_iter().collect();
        for token in unique {
            *freq.entry(token).or_default() += 1;
        }
    }

    let mut scores: HashMap<String, f32> = HashMap::new();
    for card in &kb.charges {
        let card_tokens: HashSet<_> = tokens(&format!("{} {}", card.title, card.text)).into_iter().collect();
        let mut score = 0.0;
        for token in &query {
            if !card_tokens.contains(token) {
                continue;
            }
            let df = *freq.get(token).unwrap_or(&1);
            if df > 18 {
                continue;
            }
            score += if df <= 3 { 3.0 } else { 1.4 };
        }
        scores.insert(card.number.clone(), score);
    }

    for (articles, patterns, boost) in lexicon() {
        if patterns.iter().any(|pattern| pattern.is_match(&haystack)) {
            for number in articles {
                *scores.entry(number.to_string()).or_default() += boost;
            }
        }
    }

    let mut ranked: Vec<_> = kb
        .charges
        .iter()
        .filter_map(|card| {
            let score = *scores.get(&card.number).unwrap_or(&0.0);
            (score >= 3.0).then_some((card.clone(), score))
        })
        .collect();
    ranked.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    ranked.truncate(12);

    Ok(Retrieved {
        candidates: ranked.into_iter().map(|item| item.0).collect(),
        rules: kb.rules.clone(),
    })
}

fn tokens(text: &str) -> Vec<String> {
    const STOP: &[&str] = &[
        "статья", "статьи", "кодекса", "штата", "либо", "если", "лицо", "лица", "также", "после",
        "этого", "быть", "было", "были", "есть", "этот", "который", "которая", "которые", "свободы",
        "лишения", "штраф", "суток", "региональный", "федеральный",
    ];
    normalize(text)
        .split(|ch: char| !ch.is_ascii_alphanumeric() && !('а'..='я').contains(&ch) && ch != 'ё')
        .filter(|token| token.chars().count() >= 4 && !STOP.contains(token))
        .map(str::to_string)
        .collect()
}

fn lexicon() -> Vec<(Vec<&'static str>, Vec<Regex>, f32)> {
    let rules: &[(&[&str], &[&str], f32)] = &[
        (&["6.1"], &["побо", "избил", "ударил", "удары", "телесн"], 8.0),
        (&["6.2"], &["пытался убить", "покушен"], 9.0),
        (&["6.3"], &["убил", "убийство", "застрелил"], 9.0),
        (&["7.1"], &["похит", "связал", "удерживал"], 8.0),
        (&["10.1"], &["краж", "украл"], 7.0),
        (&["10.3"], &["грабеж", "грабёж"], 8.0),
        (&["10.5"], &["угон", "угнал"], 9.0),
        (&["12.8"], &["оружи", "ствол", "пистолет", "автомат", "патрон", "без лиценз"], 12.0),
        (&["12.8.1"], &["нож в руках", "холодн"], 7.0),
        (&["13.1", "13.2", "13.2.1"], &["наркот", "косяк", "травк", "марихуан", "метамфет"], 8.0),
        (&["13.4"], &["маск", "скрыл лиц", "бронежилет"], 6.0),
        (&["16.14"], &["не явился", "скрылся от следств"], 6.0),
        (&["17.2"], &["ударил сотрудник", "ударил напарник", "ударил копа", "напал на сотрудник", "сопротивлял"], 10.0),
        (&["17.3"], &["оскорбил сотрудник", "оскорбил копа"], 7.0),
        (&["17.6"], &["не подчинил", "не отреагир", "не выполнил требован", "убежа", "бросить оружие"], 10.0),
    ];
    rules
        .iter()
        .map(|(articles, patterns, boost)| {
            (
                articles.to_vec(),
                patterns.iter().map(|pattern| Regex::new(pattern).unwrap()).collect(),
                *boost,
            )
        })
        .collect()
}

pub fn procedure_checks(transcript: &str) -> Vec<(String, String)> {
    let haystack = normalize(transcript);
    let checks: &[(&str, &[&str])] = &[
        ("Наручники", &["наручник", "заковал"]),
        ("Представление и знаки", &["представил", "жетон", "удостоверен", "нашивк"]),
        ("Первичный обыск", &["обыск", "обыскал"]),
        ("Правило Миранды", &["миранд", "право хранить молчание", "имеете право"]),
        ("Статьи задержания названы", &["стать", "подозреваетесь", "задержаны по"]),
        ("Вопрос про адвоката и звонок", &["адвокат", "позвонить"]),
    ];
    checks
        .iter()
        .map(|(item, patterns)| {
            let heard = patterns.iter().any(|pattern| haystack.contains(pattern));
            (
                (*item).to_string(),
                if heard { "прозвучало" } else { "не найдено" }.to_string(),
            )
        })
        .collect()
}
