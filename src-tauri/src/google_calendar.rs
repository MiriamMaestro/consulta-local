use tauri::command;
use serde::{Deserialize, Serialize};
use serde_json::json;

#[derive(Serialize, Deserialize, Debug)]
pub struct GCalEventData {
    pub summary: String,
    pub description: String,
    pub start_iso: String, 
    pub end_iso: String,
}

// 1. CREAR EVENTO
#[command]
pub async fn create_google_event(token: String, event: GCalEventData) -> Result<String, String> {
    let client = reqwest::Client::new();
    let body = json!({
        "summary": event.summary,
        "description": event.description,
        "start": { "dateTime": event.start_iso, "timeZone": "UTC" },
        "end": { "dateTime": event.end_iso, "timeZone": "UTC" }
    });

    let res = client.post("https://www.googleapis.com/calendar/v3/calendars/primary/events")
        .bearer_auth(token)
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    // Extraemos estado y texto al principio para no pelear con el compilador
    let status = res.status();
    let text_response = res.text().await.unwrap_or_default();

    if status.is_success() {
        if let Ok(json_res) = serde_json::from_str::<serde_json::Value>(&text_response) {
            if let Some(id) = json_res["id"].as_str() {
                return Ok(id.to_string());
            }
        }
    }
    
    Err(format!("Error de Google API: {}", text_response))
}

// 2. MODIFICAR EVENTO EXISTENTE
#[command]
pub async fn update_google_event(token: String, event_id: String, event: GCalEventData) -> Result<(), String> {
    let client = reqwest::Client::new();
    let url = format!("https://www.googleapis.com/calendar/v3/calendars/primary/events/{}", event_id);
    
    let body = json!({
        "summary": event.summary,
        "description": event.description,
        "start": { "dateTime": event.start_iso, "timeZone": "UTC" },
        "end": { "dateTime": event.end_iso, "timeZone": "UTC" }
    });

    let res = client.put(&url)
        .bearer_auth(token)
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    // Extraemos estado y texto de forma segura
    let status = res.status();
    let text_response = res.text().await.unwrap_or_default();

    if status.is_success() {
        Ok(())
    } else {
        Err(format!("Error al actualizar en Google: {}", text_response))
    }
}

// 3. ELIMINAR EVENTO
#[command]
pub async fn delete_google_event(token: String, event_id: String) -> Result<(), String> {
    let client = reqwest::Client::new();
    let url = format!("https://www.googleapis.com/calendar/v3/calendars/primary/events/{}", event_id);

    let res = client.delete(&url)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    // Extraemos estado y texto de forma segura
    let status = res.status();
    let text_response = res.text().await.unwrap_or_default();

    if status.is_success() || status.as_u16() == 410 {
        Ok(())
    } else {
        Err(format!("Error al eliminar en Google: {}", text_response))
    }
}