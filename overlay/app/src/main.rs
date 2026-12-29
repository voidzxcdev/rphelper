#![cfg_attr(windows, windows_subsystem = "windows")]

mod analyze;
mod audio;
mod download;
mod kb;
mod llm;
mod paths;
mod transcribe;

use analyze::Analysis;
use audio::Recorder;
use download::SetupProgress;
use gpui_kit::component::button::Button;
use gpui_kit::component::input::{Input, InputEvent, InputState};
use gpui_kit::component::*;
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::*;
use std::sync::mpsc::{self, Receiver};
use std::time::{Duration, Instant};

const DEMO: &str = "Сотрудник: Стоять, полиция. Вы задержаны. Гражданин достал пистолет без лицензии и ударил напарника. На требование бросить оружие не отреагировал и попытался убежать. При первичном обыске нашли косяк. Лицо было в маске. Наручники надели, права не зачитывали.";

struct Overlay {
    setup: SetupProgress,
    setup_rx: Option<Receiver<SetupProgress>>,
    model: Option<std::sync::Arc<llm::LocalModel>>,
    model_rx: Option<Receiver<Result<llm::LocalModel, String>>>,
    recorder: Option<Recorder>,
    recording_since: Option<Instant>,
    level: f32,
    transcript: Entity<InputState>,
    pending_transcript: Option<String>,
    busy: Option<String>,
    error: Option<String>,
    notice: Option<String>,
    analysis: Option<Analysis>,
    analysis_rx: Option<Receiver<Result<Analysis, String>>>,
    result_gen: usize,
    capture_game: bool,
    _input_sub: Subscription,
}

impl Overlay {
    fn new(window: &mut Window, cx: &mut Context<Self>) -> Self {
        let transcript = cx.new(|cx| {
            InputState::new(window, cx).placeholder("Здесь появится расшифровка. Её можно поправить.")
        });
        let input_sub = cx.subscribe_in(&transcript, window, |_, _, _: &InputEvent, _, cx| {
            cx.notify();
        });
        let (tx, rx) = mpsc::channel();
        std::thread::spawn(move || {
            if let Err(err) = download::ensure_models(tx.clone()) {
                let _ = tx.send(SetupProgress {
                    label: "Настройка не завершилась".into(),
                    detail: err.to_string(),
                    fraction: 0.0,
                    done: false,
                    error: Some(err.to_string()),
                });
            }
        });
        Self {
            setup: SetupProgress {
                label: "Автоматическая настройка".into(),
                detail: "Ollama не нужен. Скачиваются только файлы модели.".into(),
                fraction: 0.02,
                done: false,
                error: None,
            },
            setup_rx: Some(rx),
            model: None,
            model_rx: None,
            recorder: None,
            recording_since: None,
            level: 0.0,
            transcript,
            pending_transcript: None,
            busy: None,
            error: None,
            notice: None,
            analysis: None,
            analysis_rx: None,
            result_gen: 0,
            capture_game: true,
            _input_sub: input_sub,
        }
    }

    fn poll(&mut self, cx: &mut Context<Self>) {
        let mut finished = false;
        if let Some(rx) = self.setup_rx.as_ref() {
            while let Ok(progress) = rx.try_recv() {
                finished = progress.done;
                self.setup = progress;
            }
        }
        if finished {
            self.setup_rx = None;
            let (tx, rx) = mpsc::channel();
            self.model_rx = Some(rx);
            std::thread::spawn(move || {
                let result = llm::LocalModel::load(&paths::qwen_model_path()).map_err(|err| err.to_string());
                let _ = tx.send(result);
            });
        }
        if let Some(rx) = self.model_rx.as_ref() {
            if let Ok(result) = rx.try_recv() {
                self.model_rx = None;
                match result {
                    Ok(model) => self.model = Some(std::sync::Arc::new(model)),
                    Err(err) => self.error = Some(err),
                }
            }
        }
        if let Some(recorder) = &self.recorder {
            self.level = recorder.level();
        }
        if let Some(rx) = self.analysis_rx.as_ref() {
            if let Ok(result) = rx.try_recv() {
                self.analysis_rx = None;
                self.busy = None;
                match result {
                    Ok(analysis) => {
                        self.analysis = Some(analysis);
                        self.result_gen += 1;
                    }
                    Err(err) => self.error = Some(err),
                }
            }
        }
        if self.setup_rx.is_some()
            || self.model_rx.is_some()
            || self.analysis_rx.is_some()
            || self.recorder.is_some()
            || self.busy.is_some()
        {
            cx.notify();
        }
    }

    fn start_recording(&mut self, cx: &mut Context<Self>) {
        self.error = None;
        self.notice = None;
        self.analysis = None;
        match Recorder::start(self.capture_game) {
            Ok(recorder) => {
                if self.capture_game && !recorder.game_captured {
                    self.notice = Some("Звук игры не захвачен. Пишется микрофон.".into());
                }
                self.recorder = Some(recorder);
                self.recording_since = Some(Instant::now());
            }
            Err(err) => self.error = Some(err.to_string()),
        }
        cx.notify();
    }

    fn stop_and_analyze(&mut self, cx: &mut Context<Self>) {
        let Some(recorder) = self.recorder.take() else { return };
        self.recording_since = None;
        self.level = 0.0;
        let samples = recorder.finish();
        self.busy = Some("Расшифровываю запись…".into());
        cx.notify();
        match transcribe::transcribe(&samples) {
            Ok(text) if !text.is_empty() => {
                self.pending_transcript = Some(text.clone());
                self.run_analysis(text, cx);
            }
            Ok(_) => {
                self.busy = None;
                self.error = Some("Речь не разобрана. Впишите текст и нажмите «Разобрать».".into());
                cx.notify();
            }
            Err(err) => {
                self.busy = None;
                self.error = Some(err.to_string());
                cx.notify();
            }
        }
    }

    fn run_analysis(&mut self, text: String, cx: &mut Context<Self>) {
        self.busy = Some("Сверяю запись с законами Rockford…".into());
        self.error = None;
        let model = self.model.clone();
        let (tx, rx) = mpsc::channel();
        self.analysis_rx = Some(rx);
        std::thread::spawn(move || {
            let result = analyze::analyze(&text, model.as_deref()).map_err(|err| err.to_string());
            let _ = tx.send(result);
        });
        cx.notify();
    }
}

impl Render for Overlay {
    fn render(&mut self, _window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.poll(cx);
        if let Some(text) = self.pending_transcript.take() {
            self.transcript.update(cx, |input, cx| {
                input.set_value(text, _window, cx);
            });
        }
        let recording = self.recorder.is_some();
        let seconds = self
            .recording_since
            .map(|start| start.elapsed().as_secs())
            .unwrap_or(0);
        let ready = self.setup.done && self.model.is_some();

        div()
            .size_full()
            .bg(rgb(0x1b1d1d))
            .text_color(rgb(0xf3f3f4))
            .p_4()
            .flex()
            .flex_col()
            .gap_3()
            .child(header(ready, cx))
            .when(!self.setup.done, |this| this.child(setup_panel(&self.setup)))
            .child(record_row(recording, seconds, self.level, ready, cx))
            .child(
                div()
                    .text_sm()
                    .text_color(rgb(0xadadb2))
                    .child(if self.capture_game {
                        "Микрофон и звук игры"
                    } else {
                        "Только микрофон"
                    }),
            )
            .child(
                Button::new("game-audio")
                    .bg(rgb(0x25282c))
                    .text_color(rgb(0xf3f3f4))
                    .label(if self.capture_game {
                        "Звук игры: включён"
                    } else {
                        "Звук игры: выключен"
                    })
                    .on_click(cx.listener(|this, _, _, cx| {
                        this.capture_game = !this.capture_game;
                        cx.notify();
                    })),
            )
            .child(
                div()
                    .flex()
                    .justify_between()
                    .child(div().text_sm().child("Расшифровка"))
                    .child(
                        Button::new("demo")
                            .bg(rgb(0x25282c))
                            .text_color(rgb(0xf3f3f4))
                            .label("Пример")
                            .on_click(cx.listener(|this, _, window, cx| {
                                this.transcript.update(cx, |input, cx| {
                                    input.set_value(DEMO, window, cx);
                                });
                                this.analysis = None;
                                let _ = window;
                                cx.notify();
                            })),
                    ),
            )
            .child(Input::new(&self.transcript))
            .child(
                Button::new("analyze")
                    .label("Разобрать")
                    .bg(rgb(0x286cd7))
                    .text_color(rgb(0xffffff))
                    .disabled(recording || self.busy.is_some())
                    .on_click(cx.listener(|this, _, _, cx| {
                        let text = this.transcript.read(cx).value().to_string();
                        this.run_analysis(text, cx);
                    })),
            )
            .when_some(self.busy.clone(), |this, busy| {
                this.child(div().text_sm().text_color(rgb(0x8eb6ff)).child(busy))
            })
            .when_some(self.notice.clone(), |this, notice| {
                this.child(div().text_sm().text_color(rgb(0xadadb2)).child(notice))
            })
            .when_some(self.error.clone(), |this, error| {
                this.child(div().text_sm().text_color(rgb(0xff8d8d)).child(error))
            })
            .when_some(self.analysis.clone(), |this, analysis| {
                this.child(results(analysis, self.result_gen))
            })
    }
}

fn header(ready: bool, cx: &mut Context<Overlay>) -> impl IntoElement {
    div()
        .flex()
        .justify_between()
        .items_center()
        .child(div().text_xl().child("Rockford"))
        .child(
            div()
                .flex()
                .items_center()
                .gap_2()
                .child(
                    div()
                        .text_sm()
                        .text_color(rgb(0xadadb2))
                        .child(if ready {
                            "Qwen3.5 4B на процессоре"
                        } else {
                            "Настройка"
                        }),
                )
                .child(
                    Button::new("close")
                        .bg(rgb(0x25282c))
                        .text_color(rgb(0xf3f3f4))
                        .label("Закрыть")
                        .on_click(cx.listener(|_, _, window, _| window.remove_window())),
                ),
        )
}

fn setup_panel(setup: &SetupProgress) -> impl IntoElement {
    let width = (setup.fraction.clamp(0.0, 1.0) * 100.0) as u32;
    div()
        .rounded_lg()
        .bg(rgb(0x25282c))
        .p_3()
        .flex()
        .flex_col()
        .gap_2()
        .child(div().child(setup.label.clone()))
        .child(
            div()
                .h_2()
                .w_full()
                .rounded_full()
                .bg(rgb(0x373b42))
                .child(
                    div()
                        .h_full()
                        .rounded_full()
                        .bg(rgb(0x286cd7))
                        .w(relative(setup.fraction.clamp(0.02, 1.0)))
                        .with_animation(
                            "setup-bar",
                            Animation::new(Duration::from_millis(280)),
                            |bar, delta| bar.opacity(0.65 + delta * 0.35),
                        ),
                ),
        )
        .child(
            div()
                .text_sm()
                .text_color(rgb(0xadadb2))
                .child(format!("{} · {}%", setup.detail, width)),
        )
}

fn record_row(
    recording: bool,
    seconds: u64,
    level: f32,
    ready: bool,
    cx: &mut Context<Overlay>,
) -> impl IntoElement {
    let timer = format!("{:02}:{:02}", seconds / 60, seconds % 60);
    div()
        .flex()
        .items_center()
        .gap_3()
        .child(if recording {
            Button::new("stop")
                .label("Стоп и разобрать")
                .bg(rgb(0x8f3d32))
                .text_color(rgb(0xffffff))
                .on_click(cx.listener(|this, _, _, cx| this.stop_and_analyze(cx)))
        } else {
            Button::new("start")
                .label("Начать запись")
                .bg(rgb(0x286cd7))
                .text_color(rgb(0xffffff))
                .disabled(!ready)
                .on_click(cx.listener(|this, _, _, cx| this.start_recording(cx)))
        })
        .child(div().text_2xl().child(timer))
        .child(
            div()
                .h_2()
                .w_24()
                .rounded_full()
                .bg(rgb(0x373b42))
                .child(
                    div()
                        .h_full()
                        .rounded_full()
                        .bg(rgb(0x286cd7))
                        .w(relative(level))
                        .with_animation(
                            ("rec-pulse", recording as usize),
                            Animation::new(Duration::from_millis(700)).repeat(),
                            move |meter, delta| {
                                if recording {
                                    meter.opacity(0.45 + delta * 0.55)
                                } else {
                                    meter.opacity(1.0)
                                }
                            },
                        ),
                ),
        )
}

fn results(analysis: Analysis, generation: usize) -> impl IntoElement {
    div()
        .flex()
        .flex_col()
        .gap_2()
        .with_animation(
            ("results", generation),
            Animation::new(Duration::from_millis(320)).with_easing(ease_out_cubic),
            |panel, delta| panel.opacity(delta),
        )
        .child(
            div()
                .text_sm()
                .text_color(rgb(0x8eb6ff))
                .child(if analysis.mode == "model" {
                    "Разбор модели Qwen3.5 4B"
                } else {
                    "Поиск по базе"
                }),
        )
        .child(div().child(analysis.summary))
        .child(div().text_sm().child("Какие статьи ставить"))
        .children(analysis.charges.into_iter().enumerate().map(|(index, charge)| {
            div()
                .rounded_lg()
                .bg(rgb(0x25282c))
                .p_3()
                .flex()
                .flex_col()
                .gap_1()
                .with_animation(
                    ("charge", generation * 20 + index),
                    Animation::new(Duration::from_millis(260 + index as u64 * 40)),
                    |row, delta| row.opacity(delta),
                )
                .child(
                    div()
                        .flex()
                        .justify_between()
                        .child(div().child(format!("ст. {}", charge.number)))
                        .child(
                            div()
                                .text_sm()
                                .text_color(rgb(0xadadb2))
                                .child(format!("{} · {}", charge.kind, charge.confidence)),
                        ),
                )
                .child(div().text_sm().child(charge.title))
                .when(!charge.sanction.is_empty(), |row| {
                    row.child(
                        div()
                            .text_sm()
                            .text_color(rgb(0xadadb2))
                            .child(charge.sanction),
                    )
                })
                .child(div().text_sm().child(charge.reason))
        }))
        .child(div().text_sm().child("Связанные нормы"))
        .children(analysis.related.into_iter().map(|item| {
            div()
                .text_sm()
                .child(format!("ст. {} · {} — {}", item.number, item.relation, item.why))
        }))
        .child(div().text_sm().child("Порядок задержания"))
        .children(
            analysis
                .procedure
                .into_iter()
                .map(|(item, status)| div().text_sm().child(format!("{item}: {status}"))),
        )
        .children(
            analysis
                .missing
                .into_iter()
                .map(|item| div().text_sm().text_color(rgb(0xadadb2)).child(item)),
        )
        .child(
            div()
                .text_sm()
                .text_color(rgb(0xadadb2))
                .child(analysis.caution),
        )
}

fn ease_out_cubic(delta: f32) -> f32 {
    1.0 - (1.0 - delta).powi(3)
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    if args.iter().any(|arg| arg == "--analyze") {
        let text = args
            .iter()
            .skip(1)
            .find(|arg| arg.as_str() != "--analyze")
            .cloned()
            .unwrap_or_default();
        let model = llm::LocalModel::load(&paths::qwen_model_path()).ok();
        match analyze::analyze(&text, model.as_ref()) {
            Ok(analysis) => {
                println!("{}", analysis.summary);
                for charge in analysis.charges {
                    println!("ст. {} — {}", charge.number, charge.reason);
                }
            }
            Err(err) => {
                eprintln!("{err}");
                std::process::exit(1);
            }
        }
        return;
    }

    if std::env::args().any(|arg| arg == "--self-test") {
        match kb::retrieve(DEMO) {
            Ok(found) => {
                println!(
                    "candidates: {}",
                    found
                        .candidates
                        .iter()
                        .map(|card| card.number.as_str())
                        .collect::<Vec<_>>()
                        .join(", ")
                );
            }
            Err(err) => {
                eprintln!("{err}");
                std::process::exit(1);
            }
        }
        return;
    }

    application()
        .with_assets(assets::Assets)
        .run(|cx| {
            gpui_kit::init(cx);
            let bounds = Bounds {
                origin: point(px(48.), px(48.)),
                size: size(px(440.), px(780.)),
            };
            let task = open_window(
                WindowOptions {
                    window_bounds: Some(WindowBounds::Windowed(bounds)),
                    kind: WindowKind::PopUp,
                    titlebar: None,
                    focus: true,
                    is_resizable: true,
                    window_min_size: Some(size(px(380.), px(560.))),
                    ..Default::default()
                },
                cx,
                |window, cx| cx.new(|cx| Overlay::new(window, cx)),
            );
            cx.spawn(async move |_| {
                if let Err(err) = task.await {
                    eprintln!("Не удалось открыть окно: {err:#}");
                }
            })
            .detach();
        });
}
