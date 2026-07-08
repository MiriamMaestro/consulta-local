use rand::{distributions::Alphanumeric, Rng};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::process::Command;
use tauri::command;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use urlencoding::decode;

#[derive(Serialize, Deserialize, Debug)]
pub struct GCalEventData {
    pub summary: String,
    pub description: String,
    pub start_iso: String, 
    pub end_iso: String,
    pub location: Option<String>,
    pub generate_meet: Option<bool>,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct GoogleAuthResult {
    pub access_token: String,
    pub expires_in: u64,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct GoogleEventResult {
    pub id: String,
    pub video_call_url: Option<String>,
}

fn open_auth_url(auth_url: &str) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    let result = Command::new("open").arg(auth_url).spawn();

    #[cfg(target_os = "windows")]
    let result = Command::new("cmd")
        .args(["/C", "start", "", auth_url])
        .spawn();

    #[cfg(target_os = "linux")]
    let result = Command::new("xdg-open").arg(auth_url).spawn();

    result.map_err(|error| error.to_string())?;

    Ok(())
}

fn get_query_value(query: &str, key: &str) -> Option<String> {
    for part in query.split('&') {
        let mut pieces = part.splitn(2, '=');
        let current_key = pieces.next()?;
        let current_value = pieces.next().unwrap_or_default();

        if current_key == key {
            return decode(current_value).ok().map(|value| value.to_string());
        }
    }

    None
}

async fn write_http_response(
    stream: &mut tokio::net::TcpStream,
    status: &str,
    content_type: &str,
    body: &str,
) -> Result<(), String> {
    let response = format!(
        "HTTP/1.1 {}\r\nContent-Type: {}; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        status,
        content_type,
        body.as_bytes().len(),
        body
    );

    stream
        .write_all(response.as_bytes())
        .await
        .map_err(|error| error.to_string())
}

#[command]
pub async fn authenticate_google_calendar(client_id: String) -> Result<GoogleAuthResult, String> {
    let redirect_uri = "http://127.0.0.1:1421";
    let scope = "https://www.googleapis.com/auth/calendar.events";
    let state: String = rand::thread_rng()
        .sample_iter(&Alphanumeric)
        .take(32)
        .map(char::from)
        .collect();

    let listener = TcpListener::bind("127.0.0.1:1421")
        .await
        .map_err(|error| {
            format!(
                "No se pudo preparar la conexión local con Google Calendar en 127.0.0.1:1421: {}",
                error
            )
        })?;

    let auth_url = format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=token&scope={}&state={}&prompt=consent",
        urlencoding::encode(&client_id),
        urlencoding::encode(redirect_uri),
        urlencoding::encode(scope),
        urlencoding::encode(&state)
    );

    open_auth_url(&auth_url)?;

    loop {
        let (mut stream, _) = listener
            .accept()
            .await
            .map_err(|error| error.to_string())?;

        let mut buffer = [0_u8; 8192];
        let bytes_read = stream
            .read(&mut buffer)
            .await
            .map_err(|error| error.to_string())?;

        let request = String::from_utf8_lossy(&buffer[..bytes_read]);
        let request_path = request
            .lines()
            .next()
            .and_then(|line| line.split_whitespace().nth(1))
            .unwrap_or("/");

        if let Some(query) = request_path.strip_prefix("/token?") {
            let returned_state = get_query_value(query, "state").unwrap_or_default();

            if returned_state != state {
                write_http_response(
                    &mut stream,
                    "400 Bad Request",
                    "text/plain",
                    "La respuesta de Google no coincide con esta conexión.",
                )
                .await?;
                continue;
            }

            if let Some(error) =
                get_query_value(query, "error").filter(|value| !value.trim().is_empty())
            {
                let error_description = get_query_value(query, "error_description")
                    .unwrap_or_else(|| "Google no devolvió más detalle.".to_string());
                let body = format!(
                    "No se pudo completar la conexión con Google.\n\nError: {}\nDetalle: {}",
                    error, error_description
                );

                write_http_response(
                    &mut stream,
                    "400 Bad Request",
                    "text/plain",
                    &body,
                )
                .await?;
                return Err(format!(
                    "Google Calendar devolvió un error: {}. Detalle: {}",
                    error, error_description
                ));
            }

            let access_token = get_query_value(query, "access_token")
                .filter(|value| !value.is_empty())
                .ok_or_else(|| "Google no devolvió un token de acceso.".to_string())?;

            let expires_in = get_query_value(query, "expires_in")
                .and_then(|value| value.parse::<u64>().ok())
                .unwrap_or(3600);

            write_http_response(
                &mut stream,
                "200 OK",
                "text/html",
                "<!doctype html><meta charset=\"utf-8\"><title>ConsultaLocal</title><p>Google Calendar conectado. Ya puedes volver a ConsultaLocal.</p><script>setTimeout(() => window.close(), 1200)</script>",
            )
            .await?;

            return Ok(GoogleAuthResult {
                access_token,
                expires_in,
            });
        }

        let html = format!(
            r#"<!doctype html>
<meta charset="utf-8">
<title>ConsultaLocal</title>
<p>Conectando Google Calendar con ConsultaLocal...</p>
<script>
const values = new URLSearchParams(window.location.hash.slice(1));
const params = new URLSearchParams({{
  access_token: values.get("access_token") || "",
  expires_in: values.get("expires_in") || "3600",
  state: values.get("state") || "",
  error: values.get("error") || "",
  error_description: values.get("error_description") || ""
}});
window.location.replace("/token?" + params.toString());
</script>"#
        );

        write_http_response(&mut stream, "200 OK", "text/html", &html).await?;
    }
}

// 1. CREAR EVENTO
fn extract_video_call_url(json_res: &serde_json::Value) -> Option<String> {
    if let Some(hangout_link) = json_res["hangoutLink"].as_str() {
        return Some(hangout_link.to_string());
    }

    json_res["conferenceData"]["entryPoints"]
        .as_array()
        .and_then(|entry_points| {
            entry_points.iter().find_map(|entry_point| {
                let is_video = entry_point["entryPointType"].as_str() == Some("video");
                let uri = entry_point["uri"].as_str();

                if is_video {
                    uri.map(|value| value.to_string())
                } else {
                    None
                }
            })
        })
}

#[command]
pub async fn create_google_event(token: String, event: GCalEventData) -> Result<GoogleEventResult, String> {
    let client = reqwest::Client::new();
    let should_generate_meet = event.generate_meet.unwrap_or(false);
    let request_id: String = rand::thread_rng()
        .sample_iter(&Alphanumeric)
        .take(32)
        .map(char::from)
        .collect();

    let mut body = json!({
        "summary": event.summary,
        "description": event.description,
        "location": event.location,
        "start": { "dateTime": event.start_iso, "timeZone": "UTC" },
        "end": { "dateTime": event.end_iso, "timeZone": "UTC" }
    });

    if should_generate_meet {
        body["conferenceData"] = json!({
            "createRequest": {
                "requestId": request_id,
                "conferenceSolutionKey": {
                    "type": "hangoutsMeet"
                }
            }
        });
    }

    let mut request = client.post("https://www.googleapis.com/calendar/v3/calendars/primary/events");

    if should_generate_meet {
        request = request.query(&[("conferenceDataVersion", "1")]);
    }

    let res = request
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
                return Ok(GoogleEventResult {
                    id: id.to_string(),
                    video_call_url: extract_video_call_url(&json_res),
                });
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
        "location": event.location,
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
