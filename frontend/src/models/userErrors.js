const STORAGE_HINT = 'Comprueba que el servidor esté en marcha y que haya conexión en la red.';

export class UserVisibleError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'UserVisibleError';
    this.code = options.code || 'USER_VISIBLE_ERROR';
    this.title = options.title || 'No se pudo completar la acción';
    this.status = options.status || 0;
    this.cause = options.cause;
  }
}

export function userError(message, options = {}) {
  return new UserVisibleError(message, options);
}

export function friendlyError(error, context = 'general') {
  if (error?.name === 'UserVisibleError') {
    return {
      title: error.title,
      message: error.message,
      code: error.code
    };
  }

  if (error?.name === 'TypeError' && /fetch|network/i.test(String(error?.message || ''))) {
    return {
      title: 'Sin conexión con el servidor',
      message: `No se pudo contactar con el servidor de la aplicación. ${STORAGE_HINT}`,
      code: 'NETWORK_ERROR'
    };
  }

  if (error instanceof SyntaxError || context === 'import') {
    return {
      title: 'No se pudo leer la copia',
      message: 'El archivo seleccionado no parece ser una copia JSON válida del simulador. Elige una copia exportada desde esta app.',
      code: 'BAD_IMPORT_FILE'
    };
  }

  if (context === 'pdf') {
    return {
      title: 'No se pudo generar el PDF',
      message: 'No se ha podido crear el informe. Guarda el examen y vuelve a intentarlo.',
      code: 'PDF_ERROR'
    };
  }

  if (context === 'save') {
    return {
      title: 'No se pudieron guardar los cambios',
      message: `Los últimos cambios podrían no haberse guardado en el servidor. ${STORAGE_HINT}`,
      code: 'SAVE_ERROR'
    };
  }

  if (context === 'export') {
    return {
      title: 'No se pudo descargar la copia',
      message: 'El navegador no ha permitido descargar el archivo. Prueba de nuevo.',
      code: 'EXPORT_ERROR'
    };
  }

  return {
    title: 'Ha ocurrido un problema',
    message: 'La acción no se ha completado. Puedes seguir usando la aplicación o recargar la página.',
    code: 'UNKNOWN_ERROR'
  };
}
