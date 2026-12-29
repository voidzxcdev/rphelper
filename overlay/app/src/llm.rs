use anyhow::{anyhow, Result};
use llama_cpp_2::context::params::LlamaContextParams;
use llama_cpp_2::llama_backend::LlamaBackend;
use llama_cpp_2::llama_batch::LlamaBatch;
use llama_cpp_2::model::params::LlamaModelParams;
use llama_cpp_2::model::LlamaModel;
use llama_cpp_2::sampling::LlamaSampler;
use std::num::NonZeroU32;
use std::path::Path;

pub struct LocalModel {
    backend: LlamaBackend,
    model: LlamaModel,
}

impl LocalModel {
    pub fn load(path: &Path) -> Result<Self> {
        let backend = LlamaBackend::init().map_err(|err| anyhow!("llama backend: {err}"))?;
        let params = LlamaModelParams::default().with_n_gpu_layers(0);
        let model = LlamaModel::load_from_file(&backend, path, &params)
            .map_err(|err| anyhow!("Не удалось открыть Qwen: {err}"))?;
        Ok(Self { backend, model })
    }

    pub fn complete(&self, prompt: &str) -> Result<String> {
        let ctx_params = LlamaContextParams::default()
            .with_n_ctx(NonZeroU32::new(4096))
            .with_n_threads(num_threads());
        let mut ctx = self
            .model
            .new_context(&self.backend, ctx_params)
            .map_err(|err| anyhow!("Контекст модели: {err}"))?;

        let prompt = self.chat_prompt(prompt);
        let tokens = self.model.vocab().tokenize(prompt.as_bytes(), true, true);
        let mut batch = LlamaBatch::new(tokens.len().max(1), 1);
        for (index, token) in tokens.iter().enumerate() {
            batch
                .add(*token, index as i32, &[0], index + 1 == tokens.len())
                .map_err(|err| anyhow!("Пакет: {err}"))?;
        }
        ctx.decode(&mut batch)
            .map_err(|err| anyhow!("Разбор запроса: {err}"))?;

        let mut sampler = LlamaSampler::chain_simple([
            LlamaSampler::temp(0.1),
            LlamaSampler::greedy(),
        ]);
        let mut output = String::new();
        let mut position = tokens.len() as i32;
        for _ in 0..700 {
            let token = sampler.sample(&ctx, batch.n_tokens() - 1);
            sampler.accept(token);
            if self.model.vocab().is_eog(token) {
                break;
            }
            let piece = self.model.vocab().token_to_piece(token, false, None);
            output.push_str(&String::from_utf8_lossy(&piece));
            let visible = output.split("</think>").last().unwrap_or(&output);
            if visible.contains('}') && visible.matches('{').count() <= visible.matches('}').count() {
                break;
            }
            batch.clear();
            batch
                .add(token, position, &[0], true)
                .map_err(|err| anyhow!("Токен ответа: {err}"))?;
            position += 1;
            ctx.decode(&mut batch)
                .map_err(|err| anyhow!("Генерация: {err}"))?;
        }
        Ok(output)
    }
}

impl LocalModel {
    fn chat_prompt(&self, prompt: &str) -> String {
        let Ok(template) = self.model.chat_template(None) else {
            return prompt.to_string();
        };
        let Ok(message) = llama_cpp_2::model::LlamaChatMessage::new("user".into(), prompt.into()) else {
            return prompt.to_string();
        };
        let mut formatted = self
            .model
            .apply_chat_template(&template, &[message], true)
            .unwrap_or_else(|_| prompt.to_string());
        // Qwen3.5 otherwise spends the whole answer inside <think> and never reaches JSON.
        if !formatted.contains("</think>") {
            formatted.push_str("<think>\n\n</think>\n\n");
        }
        formatted
    }
}

fn num_threads() -> i32 {
    std::thread::available_parallelism()
        .map(|count| count.get().saturating_sub(1).max(1) as i32)
        .unwrap_or(4)
}
