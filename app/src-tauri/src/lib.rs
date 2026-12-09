//! Native shell of Stipendieverktyg.
//!
//! All application logic lives in TypeScript (see `app/src`). This Rust part only
//! opens the window and enables two Tauri plugins:
//! - `fs`: read and write files in the folders the user works in
//! - `dialog`: the native "choose folder" dialog
//! - `persisted-scope`: remembers which folders the user picked, so the app may
//!   still open them after a restart (also folders outside the home folder,
//!   e.g. another drive or a network share)
//!
//! Keeping the shell this thin means the Rust code rarely needs to change.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_persisted_scope::init())
        .run(tauri::generate_context!())
        .expect("error while running Stipendieverktyg");
}
