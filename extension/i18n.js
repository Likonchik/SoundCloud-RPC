"use strict";

const languages = { en: "English", ru: "Русский", uk: "Українська", de: "Deutsch", es: "Español" };

// Columns follow the language selector order.
const strings = {
  enabled: ["Enable Rich Presence", "Включить Rich Presence", "Увімкнути Rich Presence", "Rich Presence aktivieren", "Activar Rich Presence"],
  checking: ["Checking connection…", "Проверка связи…", "Перевірка зв’язку…", "Verbindung wird geprüft…", "Comprobando conexión…"],
  connected: ["Connected to Discord", "Discord подключён", "Discord підключено", "Mit Discord verbunden", "Discord conectado"],
  offline: ["Discord unavailable", "Discord недоступен", "Discord недоступний", "Discord nicht erreichbar", "Discord no disponible"],
  hostError: ["Check the native host", "Проверьте установку моста", "Перевірте встановлення моста", "Native Host prüfen", "Revisa el conector local"],
  disabled: ["Presence off", "Статус выключен", "Статус вимкнено", "Status deaktiviert", "Estado desactivado"],
  idle: ["Nothing playing", "Сейчас тихо", "Зараз тихо", "Keine Wiedergabe", "Sin reproducción"],
  open: ["Open SoundCloud ↗", "Открыть SoundCloud ↗", "Відкрити SoundCloud ↗", "SoundCloud öffnen ↗", "Abrir SoundCloud ↗"],
  playing: ["Now playing", "Сейчас играет", "Зараз грає", "Läuft gerade", "Reproduciendo"],
  paused: ["Paused", "На паузе", "На паузі", "Pausiert", "En pausa"],
  status: ["Discord activity", "Статус в Discord", "Статус у Discord", "Discord-Aktivität", "Actividad en Discord"],
  listening: ["Listening to", "Слушает", "Слухає", "Hört", "Escuchando"],
  game: ["Playing", "Играет", "Грає", "Spielt", "Jugando"],
  pause: ["Show paused tracks", "Показывать трек на паузе", "Показувати трек на паузі", "Titel bei Pause anzeigen", "Mostrar pistas en pausa"],
  buttons: ["Track and artist links", "Ссылки на трек и артиста", "Посилання на трек і виконавця", "Links zu Titel und Interpret", "Enlaces a pista y artista"],
  language: ["Language", "Язык", "Мова", "Sprache", "Idioma"],
  auto: ["Browser default", "Как в браузере", "Як у браузері", "Browsersprache", "Del navegador"],
  advanced: ["Advanced", "Дополнительно", "Додатково", "Erweitert", "Avanzado"],
  save: ["Save", "Сохранить", "Зберегти", "Speichern", "Guardar"],
  reset: ["Use default ID", "Вернуть стандартный ID", "Відновити типовий ID", "Standard-ID verwenden", "Usar ID predeterminado"],
  saved: ["Saved", "Сохранено", "Збережено", "Gespeichert", "Guardado"],
  check: ["Test connection", "Проверить связь", "Перевірити зв’язок", "Verbindung testen", "Probar conexión"],
  error: ["Could not save settings", "Не удалось сохранить", "Не вдалося зберегти", "Speichern fehlgeschlagen", "No se pudo guardar"],
  listen: ["Listen on SoundCloud", "Слушать на SoundCloud", "Слухати на SoundCloud", "Auf SoundCloud hören", "Escuchar en SoundCloud"],
  artist: ["Artist", "Артист", "Виконавець", "Interpret", "Artista"],
  liked: ["Liked", "Нравится", "Подобається", "Gefällt mir", "Me gusta"],
  track: ["Unknown track", "Неизвестный трек", "Невідомий трек", "Unbekannter Titel", "Pista desconocida"],
};

function languageCode(choice) {
  const code = choice === "auto" ? browser.i18n.getUILanguage().split("-")[0] : choice;
  return Object.hasOwn(languages, code) ? code : "en";
}

function translate(choice, key) {
  return strings[key][Object.keys(languages).indexOf(languageCode(choice))];
}
