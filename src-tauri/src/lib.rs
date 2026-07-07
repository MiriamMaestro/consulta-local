mod google_calendar;

use google_calendar::{
    google_calendar_connect, google_calendar_delete_event, google_calendar_disconnect,
    google_calendar_get_connection, google_calendar_list_calendars,
    google_calendar_upsert_event,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_sql::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            google_calendar_connect,
            google_calendar_disconnect,
            google_calendar_get_connection,
            google_calendar_list_calendars,
            google_calendar_upsert_event,
            google_calendar_delete_event,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
