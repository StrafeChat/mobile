/**
 * Mobile Texte des Chat-Bereichs (de), gelesen als t('mobile.chat.<key>'). All six locale files of
 * an area define the same keys (npm run check:i18n); Arabic plurals use _zero/_one/_two/
 * _few/_many/_other where the others use _one/_other.
 */
export default {
  published: 'In den Räumen veröffentlicht, die diesem folgen',
  forwarded: 'Weitergeleitet',
  listLabel: 'Nachrichten',
  loadFailed: 'Nachrichten konnten nicht geladen werden.',
  messageHint: 'Lange drücken für Aktionen, nach links wischen zum Antworten',
  openProfile: 'Öffnet das Profil',
  openProfileOf: 'Profil öffnen: {{name}}',
  jumpToUnread: 'Springt zur ersten ungelesenen Nachricht',
  emojiUnavailable: 'Dieses Emoji ist nicht mehr verfügbar',
  videoUnplayable: 'Dieses Video kann auf diesem Gerät nicht abgespielt werden.',
  audioUnplayable: 'Diese Datei kann auf diesem Gerät nicht abgespielt werden. Teile sie, um sie in einer anderen App zu öffnen.',
  fileOpenHint: 'Öffnet das Teilen-Menü, um die Datei zu öffnen oder zu sichern',
  link: {
    open: 'Link öffnen',
    copy: 'Link kopieren',
    openNamed: 'Link öffnen: {{link}}',
    openImage: 'Bild öffnen: {{name}}',
  },
  copyCode: 'Code kopieren',
  // Math (LaTeX) in messages: shown as its source (src/features/chat/body).
  math: {
    label: 'Formel',
    document: 'LaTeX-Dokument',
    inline: 'Formel: {{tex}}',
    sourceHint: 'In der App werden Formeln als LaTeX-Quelltext angezeigt',
    copy: 'LaTeX kopieren',
  },
  reactions: {
    title: 'Reaktionen',
    none: 'Niemand anzuzeigen.',
  },
};
