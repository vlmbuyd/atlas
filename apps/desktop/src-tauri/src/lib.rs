use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[cfg(target_os = "macos")]
use tauri::menu::AboutMetadata;
use tauri::menu::{Menu, MenuBuilder, MenuItem, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder};
use tauri::{AppHandle, Emitter, Manager, State, Wry};
use tauri_plugin_fs::FsExt;

/// Finder에서 .canvas 파일을 두 번 눌러 열었거나, 실행할 때 파일 경로를 받았을 때
/// 화면이 아직 준비되지 않았으면 여기 모아 두었다가 화면이 가져갑니다.
#[derive(Default)]
struct Opened(Mutex<Vec<String>>);

#[tauri::command]
fn take_opened_files(state: State<Opened>) -> Vec<String> {
    std::mem::take(&mut *state.0.lock().unwrap())
}

fn is_canvas(p: &Path) -> bool {
    p.extension().map(|e| e.eq_ignore_ascii_case("canvas")).unwrap_or(false)
}

/// 고른 파일이 있는 폴더를 읽고 쓸 수 있게 열어 두고, 화면에 알립니다.
fn open_files(app: &AppHandle, paths: Vec<PathBuf>) {
    let files: Vec<String> = paths
        .into_iter()
        .filter(|p| is_canvas(p))
        .filter_map(|p| {
            if let Some(dir) = p.parent() {
                let _ = app.fs_scope().allow_directory(dir, true);
            }
            p.to_str().map(String::from)
        })
        .collect();
    if files.is_empty() {
        return;
    }
    app.state::<Opened>().0.lock().unwrap().extend(files.iter().cloned());
    let _ = app.emit("open-files", files);
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn args_to_paths(args: impl IntoIterator<Item = String>, cwd: Option<&Path>) -> Vec<PathBuf> {
    args.into_iter()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .map(|a| {
            let p = PathBuf::from(a);
            match cwd {
                Some(c) if p.is_relative() => c.join(p),
                _ => p,
            }
        })
        .collect()
}

fn item(app: &AppHandle, id: &str, label: &str, key: Option<&str>) -> tauri::Result<MenuItem<Wry>> {
    let b = MenuItemBuilder::with_id(id, label);
    match key {
        Some(k) => b.accelerator(k).build(app),
        None => b.build(app),
    }
}

fn menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let sep = || PredefinedMenuItem::separator(app);
    let reveal = if cfg!(target_os = "macos") { "Finder에서 보기" } else { "파일 위치 열기" };

    let mut file = SubmenuBuilder::new(app, "파일")
        .item(&item(app, "new", "새 지도", Some("CmdOrCtrl+N"))?)
        .item(&item(app, "open", "열기…", Some("CmdOrCtrl+O"))?)
        .item(&item(app, "open-folder", "폴더 열기…", Some("CmdOrCtrl+Shift+O"))?)
        .item(&sep()?)
        .item(&item(app, "save", "저장", Some("CmdOrCtrl+S"))?)
        .item(&item(app, "save-as", "다른 이름으로 저장…", Some("CmdOrCtrl+Shift+S"))?)
        .item(&item(app, "reveal", reveal, None)?)
        .item(&sep()?)
        .item(&item(app, "export", "이미지로 내보내기…", Some("CmdOrCtrl+Shift+E"))?)
        .item(&item(app, "share", "링크로 공유…", None)?)
        .item(&item(app, "publish", "블로그로 보내기…", Some("CmdOrCtrl+Shift+B"))?);
    if !cfg!(target_os = "macos") {
        file = file
            .item(&sep()?)
            .item(&item(app, "settings", "설정…", Some("CmdOrCtrl+,"))?)
            .item(&item(app, "update", "업데이트 확인…", None)?)
            .item(&sep()?)
            .item(&PredefinedMenuItem::quit(app, Some("끝내기"))?);
    }
    let file = file.build()?;

    // 실행 취소와 다시 실행은 편집기가 직접 받도록 메뉴에 넣지 않습니다.
    let edit = SubmenuBuilder::new(app, "편집")
        .item(&PredefinedMenuItem::cut(app, Some("오려 두기"))?)
        .item(&PredefinedMenuItem::copy(app, Some("복사하기"))?)
        .item(&PredefinedMenuItem::paste(app, Some("붙여 넣기"))?)
        .item(&PredefinedMenuItem::select_all(app, Some("모두 고르기"))?)
        .build()?;
    let view = SubmenuBuilder::new(app, "보기")
        .item(&item(app, "side", "지도 목록", Some("CmdOrCtrl+\\"))?)
        .item(&item(app, "ai", "AI와 함께 만들기", Some("CmdOrCtrl+J"))?)
        .item(&sep()?)
        .item(&PredefinedMenuItem::fullscreen(app, Some("전체 화면"))?).build()?;
    let window = SubmenuBuilder::new(app, "윈도우")
        .item(&PredefinedMenuItem::minimize(app, Some("최소화"))?)
        .item(&PredefinedMenuItem::maximize(app, Some("확대/축소"))?)
        .item(&sep()?)
        .item(&PredefinedMenuItem::close_window(app, Some("창 닫기"))?)
        .build()?;

    #[allow(unused_mut)]
    let mut m = MenuBuilder::new(app);
    #[cfg(target_os = "macos")]
    {
        let about = AboutMetadata { name: Some("atlas".into()), version: Some(app.package_info().version.to_string()), ..Default::default() };
        let atlas = SubmenuBuilder::new(app, "atlas")
            .item(&PredefinedMenuItem::about(app, Some("atlas에 관하여"), Some(about))?)
            .item(&item(app, "update", "업데이트 확인…", None)?)
            .item(&sep()?)
            .item(&item(app, "settings", "설정…", Some("CmdOrCtrl+,"))?)
            .item(&sep()?)
            .item(&PredefinedMenuItem::services(app, Some("서비스"))?)
            .item(&sep()?)
            .item(&PredefinedMenuItem::hide(app, Some("atlas 가리기"))?)
            .item(&PredefinedMenuItem::hide_others(app, Some("기타 가리기"))?)
            .item(&PredefinedMenuItem::show_all(app, Some("모두 보기"))?)
            .item(&sep()?)
            .item(&PredefinedMenuItem::quit(app, Some("atlas 끝내기"))?)
            .build()?;
        m = m.item(&atlas);
    }
    m.item(&file).item(&edit).item(&view).item(&window).build()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // 이미 켜져 있을 때 파일을 열면 새 창을 띄우지 않고 켜져 있는 창에서 엽니다. 맨 먼저 등록해야 합니다.
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            open_files(app, args_to_paths(args, Some(Path::new(&cwd))));
        }))
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        // 한 번 고른 폴더는 다음에 켤 때도 읽고 쓸 수 있게 기억합니다.
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .manage(Opened::default())
        .invoke_handler(tauri::generate_handler![take_opened_files])
        .menu(menu)
        .on_menu_event(|app, event| {
            let _ = app.emit("menu", event.id().0.clone());
        })
        .setup(|app| {
            let handle = app.handle().clone();
            let cwd = std::env::current_dir().ok();
            open_files(&handle, args_to_paths(std::env::args(), cwd.as_deref()));
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("atlas를 시작하지 못했습니다")
        .run(|app, event| {
            // macOS는 Finder에서 연 파일을 실행 인자가 아니라 이 이벤트로 넘겨 줍니다.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = event {
                let paths = urls.into_iter().filter_map(|u| u.to_file_path().ok()).collect();
                open_files(app, paths);
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app, event);
        });
}
