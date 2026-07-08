const CLIENT_ID = "TU_CLIENT_ID_DE_GOOGLE_CLOUD.apps.googleusercontent.com";
const SCOPES = "https://www.googleapis.com/auth/calendar.events";
// Usamos localhost en el puerto que levante tu app de desarrollo, o una URI de redirección registrada
const REDIRECT_URI = "http://localhost:1420"; 

export const loginWithGoogle = (): void => {
  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${CLIENT_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&response_type=token&scope=${encodeURIComponent(SCOPES)}`;
  
  // Abrimos la ventana de login externa para que el usuario autorice
  window.location.href = authUrl;
};

// Función útil para calcular el ISO string final sumando la duración
export const getEventTimes = (startDateStr: string, durationMinutes: number) => {
  const start = new Date(startDateStr);
  const end = new Date(start.getTime() + durationMinutes * 60000);
  return {
    start_iso: start.toISOString(),
    end_iso: end.toISOString()
  };
};