/**
 * Textos móviles del área de chat (es), leídos como t('mobile.chat.<key>'). All six locale files of
 * an area define the same keys (npm run check:i18n); Arabic plurals use _zero/_one/_two/
 * _few/_many/_other where the others use _one/_other.
 */
export default {
  published: 'Publicado en las salas que siguen a esta',
  forwarded: 'Reenviado',
  listLabel: 'Mensajes',
  loadFailed: 'No se pudieron cargar los mensajes.',
  messageHint: 'Mantén pulsado para ver acciones; desliza a la izquierda para responder',
  openProfile: 'Abre su perfil',
  openProfileOf: 'Abrir perfil: {{name}}',
  jumpToUnread: 'Salta al primer mensaje sin leer',
  emojiUnavailable: 'Este emoji ya no está disponible',
  videoUnplayable: 'Este vídeo no se puede reproducir en este dispositivo.',
  audioUnplayable: 'Este archivo no se puede reproducir en este dispositivo. Compártelo para abrirlo en otra app.',
  fileOpenHint: 'Abre el menú de compartir para abrir o guardar el archivo',
  link: {
    open: 'Abrir enlace',
    copy: 'Copiar enlace',
    openNamed: 'Abrir enlace: {{link}}',
    openImage: 'Abrir imagen: {{name}}',
  },
  copyCode: 'Copiar código',
  // Math (LaTeX) in messages: shown as its source (src/features/chat/body).
  math: {
    label: 'Fórmula',
    document: 'Documento LaTeX',
    inline: 'Fórmula: {{tex}}',
    sourceHint: 'En la app, las fórmulas se muestran como su código LaTeX',
    copy: 'Copiar LaTeX',
  },
  reactions: {
    title: 'Reacciones',
    none: 'No hay nadie que mostrar.',
  },
};
