use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use chrono::{DateTime, Utc};
use rand::Rng;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::PathBuf;
use std::time::Duration;
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::time::timeout;

const AUTH_URL: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const CALENDAR_SCOPE: &str = "https://www.googleapis.com/auth/calendar.events";
const USERINFO_URL: &str = "https://www.googleapis.com/oauth2/v2/userinfo";
const CALENDAR_LIST_URL: &str = "https://www.googleapis.com/calendar/v3/users/me/calendarList";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TokenData {
    pub client_id: String,
    pub client_secret: String,
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_at: Option<String>,
    pub account_email: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleConnectionStatus {
    pub is_connected: bool,
    pub account_email: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleCalendarItem {
    pub id: String,
    pub name: String,
    pub primary: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleAuthResult {
    pub account_email: String,
}

#[derive(Debug, Deserialize)]
struct TokenResponse {
    access_token: String,
    refresh_token: Option<String>,
    expires_in: Option<i64>,
}

#[derive(Debug, Deserialize)]
struct UserInfoResponse {
    email: String,
}

#[derive(Debug, Deserialize)]
struct CalendarListResponse {
    items: Option<Vec<CalendarListEntry>>,
}

#[derive(Debug, Deserialize)]
struct CalendarListEntry {
    id: String,
    summary: String,
    primary: Option<bool>,
}

#[derive(Debug, Serialize)]
struct EventDateTime {
    date_time: String,
    time_zone: String,
}

#[derive(Debug, Serialize)]
struct EventBody {
    summary: String,
    description: Option<String>,
    start: EventDateTime,
    end: EventDateTime,
    status: Option<String>,
}

#[derive(Debug, Deserialize)]
struct EventResponse {
    id: String,
}

fn tokens_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?
        .join("google_calendar");

    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir.join("tokens.json"))
}

fn load_tokens(app: &AppHandle) -> Result<Option<TokenData>, String> {
    let path = tokens_path(app)?;

    if !path.exists() {
        return Ok(None);
    }

    let raw = fs::read_to_string(path).map_err(|error| error.to_string())?;
    serde_json::from_str(&raw).map_err(|error| error.to_string())
}

fn save_tokens(app: &AppHandle, tokens: &TokenData) -> Result<(), String> {
    let path = tokens_path(app)?;
    let raw = serde_json::to_string_pretty(tokens).map_err(|error| error.to_string())?;
    fs::write(path, raw).map_err(|error| error.to_string())
}

fn delete_tokens(app: &AppHandle) -> Result<(), String> {
    let path = tokens_path(app)?;

    if path.exists() {
        fs::remove_file(path).map_err(|error| error.to_string())?;
    }

    Ok(())
}

fn generate_code_verifier() -> String {
    const CHARS: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
    let mut rng = rand::thread_rng();
    (0..64)
        .map(|_| CHARS[rng.gen_range(0..CHARS.len())] as char)
        .collect()
}

fn code_challenge(verifier: &str) -> String {
    let hash = Sha256::digest(verifier.as_bytes());
    URL_SAFE_NO_PAD.encode(hash)
}

fn is_token_expired(expires_at: &Option<String>) -> bool {
    let Some(value) = expires_at else {
        return true;
    };

    let Ok(parsed) = DateTime::parse_from_rfc3339(value) else {
        return true;
    };

    parsed < Utc::now() + chrono::Duration::minutes(1)
}

async fn exchange_code(
    client: &Client,
    client_id: &str,
    client_secret: &str,
    code: &str,
    redirect_uri: &str,
    code_verifier: &str,
) -> Result<TokenResponse, String> {
    let response = client
        .post(TOKEN_URL)
        .form(&[
            ("client_id", client_id),
            ("client_secret", client_secret),
            ("code", code),
            ("code_verifier", code_verifier),
            ("redirect_uri", redirect_uri),
            ("grant_type", "authorization_code"),
        ])
        .send()
        .await
        .map_err(|error| error.to_string())?;

    if !response.status().is_success() {
        let body = response.text().await.unwrap_or_default();
        return Err(format!("No se pudo obtener el token de Google: {body}"));
    }

    response
        .json::<TokenResponse>()
        .await
        .map_err(|error| error.to_string())
}

async fn refresh_access_token(
    client: &Client,
    tokens: &TokenData,
) -> Result<TokenData, String> {
    let refresh_token = tokens
        .refresh_token
        .as_ref()
        .ok_or_else(|| "No hay refresh token guardado. Vuelve a conectar Google.".to_string())?;

    let response = client
        .post(TOKEN_URL)
        .form(&[
            ("client_id", tokens.client_id.as_str()),
            ("client_secret", tokens.client_secret.as_str()),
            ("refresh_token", refresh_token.as_str()),
            ("grant_type", "refresh_token"),
        ])
        .send()
        .await
        .map_err(|error| error.to_string())?;

    if !response.status().is_success() {
        let body = response.text().await.unwrap_or_default();
        return Err(format!("No se pudo renovar el token de Google: {body}"));
    }

    let refreshed = response
        .json::<TokenResponse>()
        .await
        .map_err(|error| error.to_string())?;

    let expires_at = refreshed.expires_in.map(|seconds| {
        (Utc::now() + chrono::Duration::seconds(seconds)).to_rfc3339()
    });

    Ok(TokenData {
        client_id: tokens.client_id.clone(),
        client_secret: tokens.client_secret.clone(),
        access_token: refreshed.access_token,
        refresh_token: tokens.refresh_token.clone().or(refreshed.refresh_token),
        expires_at,
        account_email: tokens.account_email.clone(),
    })
}

async fn ensure_valid_tokens(app: &AppHandle) -> Result<TokenData, String> {
    let client = Client::new();
    let mut tokens = load_tokens(app)?.ok_or_else(|| {
        "Google Calendar no está conectado. Configúralo en Ajustes.".to_string()
    })?;

    if is_token_expired(&tokens.expires_at) {
        tokens = refresh_access_token(&client, &tokens).await?;
        save_tokens(app, &tokens)?;
    }

    Ok(tokens)
}

async fn fetch_account_email(client: &Client, access_token: &str) -> Result<String, String> {
    let response = client
        .get(USERINFO_URL)
        .bearer_auth(access_token)
        .send()
        .await
        .map_err(|error| error.to_string())?;

    if !response.status().is_success() {
        let body = response.text().await.unwrap_or_default();
        return Err(format!("No se pudo obtener el email de Google: {body}"));
    }

    let user = response
        .json::<UserInfoResponse>()
        .await
        .map_err(|error| error.to_string())?;

    Ok(user.email)
}

async fn wait_for_auth_code(
    listener: TcpListener,
    expected_state: &str,
) -> Result<String, String> {
    let result = timeout(Duration::from_secs(180), async {
        loop {
            let (mut socket, _) = listener
                .accept()
                .await
                .map_err(|error| error.to_string())?;

            let mut buffer = vec![0_u8; 8192];
            let bytes_read = socket
                .read(&mut buffer)
                .await
                .map_err(|error| error.to_string())?;

            let request = String::from_utf8_lossy(&buffer[..bytes_read]);
            let request_line = request.lines().next().unwrap_or_default();
            let path = request_line
                .split_whitespace()
                .nth(1)
                .unwrap_or_default();

            let mut code: Option<String> = None;
            let mut state: Option<String> = None;
            let mut error_message: Option<String> = None;

            if let Some(query) = path.split('?').nth(1) {
                for pair in query.split('&') {
                    let mut parts = pair.splitn(2, '=');
                    let key = parts.next().unwrap_or_default();
                    let value = parts
                        .next()
                        .unwrap_or_default()
                        .replace('+', " ");

                    match key {
                        "code" => code = Some(urlencoding::decode(&value).map_err(|e| e.to_string())?.into_owned()),
                        "state" => state = Some(urlencoding::decode(&value).map_err(|e| e.to_string())?.into_owned()),
                        "error" => error_message = Some(urlencoding::decode(&value).map_err(|e| e.to_string())?.into_owned()),
                        _ => {}
                    }
                }
            }

            let response_body = r#"<!DOCTYPE html>
<html lang="es">
  <head><meta charset="utf-8"><title>ConsultaLocal</title></head>
  <body style="font-family: sans-serif; padding: 2rem;">
    <h1>Conexión completada</h1>
    <p>Ya puedes volver a ConsultaLocal.</p>
  </body>
</html>"#;

            let http_response = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                response_body.len(),
                response_body
            );

            let _ = socket.write_all(http_response.as_bytes()).await;
            let _ = socket.shutdown().await;

            if let Some(error) = error_message {
                return Err(format!("Google rechazó la autorización: {error}"));
            }

            if state.as_deref() != Some(expected_state) {
                continue;
            }

            if let Some(auth_code) = code {
                return Ok(auth_code);
            }
        }
    })
    .await;

    match result {
        Ok(inner) => inner,
        Err(_) => Err("Tiempo de espera agotado al conectar con Google.".to_string()),
    }
}

#[tauri::command]
pub async fn google_calendar_connect(
    app: AppHandle,
    client_id: String,
    client_secret: String,
) -> Result<GoogleAuthResult, String> {
    let client_id = client_id.trim().to_string();
    let client_secret = client_secret.trim().to_string();

    if client_id.is_empty() || client_secret.is_empty() {
        return Err("El Client ID y el Client Secret son obligatorios.".to_string());
    }

    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|error| format!("No se pudo iniciar el servidor OAuth local: {error}"))?;

    let port = listener
        .local_addr()
        .map_err(|error| error.to_string())?
        .port();

    let redirect_uri = format!("http://127.0.0.1:{port}");
    let state = generate_code_verifier();
    let code_verifier = generate_code_verifier();
    let challenge = code_challenge(&code_verifier);

    let auth_url = format!(
        "{AUTH_URL}?client_id={}&redirect_uri={}&response_type=code&scope={}&state={}&code_challenge={}&code_challenge_method=S256&access_type=offline&prompt=consent",
        urlencoding::encode(&client_id),
        urlencoding::encode(&redirect_uri),
        urlencoding::encode(CALENDAR_SCOPE),
        urlencoding::encode(&state),
        urlencoding::encode(&challenge),
    );

    app.opener()
        .open_url(auth_url, None::<&str>)
        .map_err(|error| error.to_string())?;

    let auth_code = wait_for_auth_code(listener, &state).await?;
    let http_client = Client::new();
    let token_response = exchange_code(
        &http_client,
        &client_id,
        &client_secret,
        &auth_code,
        &redirect_uri,
        &code_verifier,
    )
    .await?;

    let expires_at = token_response.expires_in.map(|seconds| {
        (Utc::now() + chrono::Duration::seconds(seconds)).to_rfc3339()
    });

    let account_email =
        fetch_account_email(&http_client, &token_response.access_token).await?;

    let tokens = TokenData {
        client_id,
        client_secret,
        access_token: token_response.access_token,
        refresh_token: token_response.refresh_token,
        expires_at,
        account_email: Some(account_email.clone()),
    };

    save_tokens(&app, &tokens)?;

    Ok(GoogleAuthResult { account_email })
}

#[tauri::command]
pub async fn google_calendar_disconnect(app: AppHandle) -> Result<(), String> {
    delete_tokens(&app)
}

#[tauri::command]
pub async fn google_calendar_get_connection(
    app: AppHandle,
) -> Result<GoogleConnectionStatus, String> {
    let tokens = load_tokens(&app)?;

    Ok(GoogleConnectionStatus {
        is_connected: tokens.is_some(),
        account_email: tokens.and_then(|token| token.account_email),
    })
}

#[tauri::command]
pub async fn google_calendar_list_calendars(
    app: AppHandle,
) -> Result<Vec<GoogleCalendarItem>, String> {
    let client = Client::new();
    let tokens = ensure_valid_tokens(&app).await?;

    let response = client
        .get(CALENDAR_LIST_URL)
        .bearer_auth(&tokens.access_token)
        .send()
        .await
        .map_err(|error| error.to_string())?;

    if !response.status().is_success() {
        let body = response.text().await.unwrap_or_default();
        return Err(format!("No se pudo listar los calendarios: {body}"));
    }

    let payload = response
        .json::<CalendarListResponse>()
        .await
        .map_err(|error| error.to_string())?;

    let calendars = payload
        .items
        .unwrap_or_default()
        .into_iter()
        .map(|entry| GoogleCalendarItem {
            id: entry.id,
            name: entry.summary,
            primary: entry.primary.unwrap_or(false),
        })
        .collect();

    Ok(calendars)
}

#[tauri::command]
pub async fn google_calendar_upsert_event(
    app: AppHandle,
    calendar_id: String,
    event_id: Option<String>,
    summary: String,
    description: Option<String>,
    start_at: String,
    end_at: String,
    status: String,
) -> Result<String, String> {
    if status == "cancelled" {
        if let Some(existing_event_id) = event_id {
            return google_calendar_delete_event(app, calendar_id, existing_event_id).await;
        }

        return Err("No hay evento de Google que eliminar.".to_string());
    }

    let client = Client::new();
    let tokens = ensure_valid_tokens(&app).await?;

    let event_status = if status == "completed" || status == "no_show" {
        Some("confirmed".to_string())
    } else {
        Some("confirmed".to_string())
    };

    let body = EventBody {
        summary,
        description,
        start: EventDateTime {
            date_time: start_at,
            time_zone: "Europe/Madrid".to_string(),
        },
        end: EventDateTime {
            date_time: end_at,
            time_zone: "Europe/Madrid".to_string(),
        },
        status: event_status,
    };

    let response = if let Some(existing_event_id) = event_id {
        client
            .put(format!(
                "https://www.googleapis.com/calendar/v3/calendars/{}/events/{}",
                urlencoding::encode(&calendar_id),
                urlencoding::encode(&existing_event_id)
            ))
            .bearer_auth(&tokens.access_token)
            .json(&body)
            .send()
            .await
            .map_err(|error| error.to_string())?
    } else {
        client
            .post(format!(
                "https://www.googleapis.com/calendar/v3/calendars/{}/events",
                urlencoding::encode(&calendar_id)
            ))
            .bearer_auth(&tokens.access_token)
            .json(&body)
            .send()
            .await
            .map_err(|error| error.to_string())?
    };

    if !response.status().is_success() {
        let body = response.text().await.unwrap_or_default();
        return Err(format!("No se pudo guardar el evento en Google Calendar: {body}"));
    }

    let saved = response
        .json::<EventResponse>()
        .await
        .map_err(|error| error.to_string())?;

    Ok(saved.id)
}

#[tauri::command]
pub async fn google_calendar_delete_event(
    app: AppHandle,
    calendar_id: String,
    event_id: String,
) -> Result<String, String> {
    let client = Client::new();
    let tokens = ensure_valid_tokens(&app).await?;

    let response = client
        .delete(format!(
            "https://www.googleapis.com/calendar/v3/calendars/{}/events/{}",
            urlencoding::encode(&calendar_id),
            urlencoding::encode(&event_id)
        ))
        .bearer_auth(&tokens.access_token)
        .send()
        .await
        .map_err(|error| error.to_string())?;

    if !response.status().is_success() && response.status().as_u16() != 404 {
        let body = response.text().await.unwrap_or_default();
        return Err(format!("No se pudo eliminar el evento de Google Calendar: {body}"));
    }

    Ok(event_id)
}
