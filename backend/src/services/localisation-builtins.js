'use strict';

// Product-maintained language packs. Untranslated screens continue to use English.
const entries = {
  'nav.home': ['Home', 'Acasă', 'Startseite'],
  'nav.messages': ['Messages', 'Mesaje', 'Nachrichten'],
  'nav.channels': ['Channels', 'Canale', 'Kanäle'],
  'nav.people': ['People', 'Persoane', 'Personen'],
  'nav.communities': ['Communities', 'Comunități', 'Communitys'],
  'nav.discover': ['Discover', 'Descoperă', 'Entdecken'],
  'nav.marketplace': ['Marketplace', 'Catalog', 'Marktplatz'],
  'nav.activities': ['Activities', 'Activități', 'Aktivitäten'],
  'nav.notifications': ['Notifications', 'Notificări', 'Benachrichtigungen'],
  'nav.alerts': ['Alerts', 'Alerte', 'Hinweise'],
  'nav.settings': ['Settings', 'Setări', 'Einstellungen'],
  'nav.collections': ['Collections', 'Colecții', 'Sammlungen'],
  'nav.you': ['You', 'Profilul tău', 'Dein Profil'],
  'nav.federation': ['Federation', 'Federație', 'Föderation'],
  'nav.friends': ['Friends', 'Prieteni', 'Freunde'],
  'nav.direct': ['Direct messages', 'Mesaje directe', 'Direktnachrichten'],
  'nav.places': ['Your places', 'Spațiile tale', 'Deine Bereiche'],
  'action.search': ['Search', 'Caută', 'Suchen'],
  'action.send': ['Send', 'Trimite', 'Senden'],
  'action.sending': ['Sending…', 'Se trimite…', 'Wird gesendet…'],
  'action.cancel': ['Cancel', 'Anulează', 'Abbrechen'],
  'action.save': ['Save', 'Salvează', 'Speichern'],
  'action.saving': ['Saving…', 'Se salvează…', 'Wird gespeichert…'],
  'action.delete': ['Delete', 'Șterge', 'Löschen'],
  'action.reply': ['Reply', 'Răspunde', 'Antworten'],
  'composer.edit': ['Edit message', 'Editează mesajul', 'Nachricht bearbeiten'],
  'composer.editing': ['Editing message', 'Editezi mesajul', 'Nachricht wird bearbeitet'],
  'composer.write': ['Write a message', 'Scrie un mesaj', 'Nachricht schreiben'],
  'composer.reply': ['Reply in thread', 'Răspunde în fir', 'Im Thread antworten'],
  'composer.recipient': ['Message {name}', 'Mesaj pentru {name}', 'Nachricht an {name}'],
  'composer.topic': ['Start a topic in {name}', 'Deschide un subiect în {name}', 'Ein Thema in {name} starten'],
  'settings.appearance': ['Appearance', 'Aspect', 'Darstellung'],
  'settings.sections': ['Settings sections', 'Secțiuni de setări', 'Einstellungsbereiche'],

  'composer.attach': ['Attach a file', 'Atașează un fișier', 'Datei anhängen'],
  'language.title': ['Language', 'Limbă', 'Sprache'],
  'language.summary': [
    'Choose your interface language. Untranslated sections stay in English.',
    'Alege limba interfeței. Secțiunile netraduse rămân în engleză.',
    'Wähle die Sprache der Benutzeroberfläche. Nicht übersetzte Bereiche bleiben auf Englisch.',
  ],
  'language.available': ['Available languages', 'Limbi disponibile', 'Verfügbare Sprachen'],
  'language.loading': ['Reading the languages…', 'Se încarcă limbile…', 'Sprachen werden geladen…'],
  'language.selected': ['In use', 'Selectată', 'Aktiv'],
  'language.changing': ['Setting…', 'Se aplică…', 'Wird übernommen…'],
  'language.choose': ['Use', 'Alege', 'Verwenden'],
  'language.saved': ['Language updated.', 'Limba a fost schimbată.', 'Sprache aktualisiert.'],
  'language.empty': ['No additional languages are available.', 'Nu sunt disponibile alte limbi.', 'Keine weiteren Sprachen verfügbar.'],
};

const builtins = [['en', 'English'], ['ro', 'Română'], ['de', 'Deutsch']].map(([locale, label], index) => ({
  locale, label, version: '1.0.0', serverId: null,
  strings: index === 0 ? {} : Object.fromEntries(Object.entries(entries).map(([key, text]) => [key, text[index]])),
}));

module.exports = {
  builtins,
  english: Object.fromEntries(Object.entries(entries).map(([key, text]) => [key, text[0]])),
};
