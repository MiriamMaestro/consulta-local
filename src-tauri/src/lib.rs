// 1. Declaramos el módulo de Google Calendar al inicio del archivo
mod google_calendar;

// Si ya tienes otros módulos declarados aquí (como mod db; o similares), déjalos intactos.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        // 2. Aquí registramos los comandos importándolos desde el módulo
        .invoke_handler(tauri::generate_handler![
            google_calendar::authenticate_google_calendar,
            google_calendar::create_google_event,
            google_calendar::update_google_event,
            google_calendar::delete_google_event
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
