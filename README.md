<div align="center">
  <img src="frontend/public/icons/vialpda-logo.svg" alt="VialPDA" width="104" />
  <h1>VialPDA</h1>
  <p><strong>Hoja de calificación digital para simulacros prácticos del Permiso B</strong></p>

  <p>
    <img src="https://img.shields.io/badge/PWA-Mobile--First-172B4D?style=flat-square" alt="PWA Mobile-First" />
    <img src="https://img.shields.io/badge/2FA-TOTP%20Obligatorio-0F766E?style=flat-square" alt="2FA TOTP" />
    <img src="https://img.shields.io/badge/RGPD%20%26%20LSSI--CE-Cumplimiento-166534?style=flat-square" alt="RGPD y LSSI-CE" />
    <img src="https://img.shields.io/badge/Docker%20%7C%20Python-Listo-3776AB?style=flat-square" alt="Docker y Python" />
  </p>

  <p>
    <a href="#-qué-es-vialpda">Qué es</a> ·
    <a href="#-cómo-se-usa">Cómo se usa</a> ·
    <a href="#-cómo-se-arranca">Cómo se arranca</a> ·
    <a href="#-primer-acceso">Primer acceso</a>
  </p>
</div>

> [!NOTE]
> **Herramienta independiente:** **VialPDA** está pensada para uso formativo y gestión interna de autoescuelas. No es una aplicación oficial ni está afiliada o avalada por la Dirección General de Tráfico (DGT).

---

## 📱 ¿Qué es VialPDA?

**VialPDA** sustituye la hoja de papel en las clases prácticas de conducción por una aplicación táctil pensada para usar directamente desde el **móvil o tablet** durante el trayecto.

| | Función | Para qué sirve |
| :---: | :--- | :--- |
| 📝 | **Hoja PDA en vivo** | Marca faltas **Leves (`L`)**, **Deficientes (`D`)** o **Eliminatorias (`E`)** con un toque, añade notas por punto del recorrido y consulta el resultado **`APTO / NO APTO`** al instante. |
| ⏱️ | **Cronómetros integrados** | Lleva el tiempo total del simulacro, registra tiempos de maniobras/estacionamiento y controla una cuenta atrás configurable (25 min por defecto) con aviso sonoro. |
| 📄 | **Expedientes e informes** | Guarda el historial de cada alumno y genera **actas imprimibles**, **PDF** listos para descargar o compartir, y exportaciones **CSV / JSON**. |
| 🔐 | **Acceso privado y RGPD** | Solo entran profesores autorizados (con **2FA**), incluye avisos legales, control de retención de datos y portabilidad/supresión RGPD por alumno. |

---

## 🚦 ¿Cómo se usa?

```text
1. Inicia sesión (2FA) ──▶ 2. Elige o crea alumno ──▶ 3. Evalúa en ruta ──▶ 4. Guarda y descarga PDF
```

1. **Entra con tu cuenta:** introduce usuario, contraseña y tu código de verificación en dos pasos (**Google Authenticator**, **Microsoft Authenticator** o **Authy**).
2. **Selecciona un alumno (o crea uno nuevo):** busca por nombre o teléfono y pulsa **`+ Nuevo examen`** para empezar un simulacro o **`Continuar evaluación`** si dejaste uno en curso.
3. **Califica durante la práctica:** usa la barra superior para iniciar el reloj, filtra o busca entre los bloques de faltas y pulsa **`+`** / **`−`** para anotarlas. La app calcula automáticamente si el simulacro es **`APTO`** o **`NO APTO`**:

| Falta | Criterio automático de **NO APTO** |
| :--- | :--- |
| **Eliminatoria (`E`)** | `1` o más faltas eliminatorias |
| **Deficiente (`D`)** | `2` o más faltas deficientes |
| **Combinada (`D` + `L`)** | `1` falta deficiente y `5` o más leves |
| **Leve (`L`)** | `10` o más faltas leves |

4. **Guarda y entrega el informe:** al finalizar, el simulacro queda guardado en la ficha del alumno listo para **Descargar PDF**, **Compartir PDF**, **Imprimir Acta** o exportar en **CSV**.

---

## 🚀 ¿Cómo se arranca?

### Opción 1 · En Windows / local (más rápida)

Si tienes **Python 3.12+** y **Node.js** instalados, basta con ejecutar el lanzador:

```powershell
.\start.bat
```

O manualmente:

```powershell
npm.cmd install
npm.cmd run build
pip install -r requirements.txt
python app.py
```

Después abre **`http://localhost:8090`** en tu navegador (o `http://<IP-de-tu-PC>:8090` desde el móvil en tu misma red Wi-Fi).

> *(Opcional)* Si quieres usar tu propio servidor **MySQL** o personalizar opciones, copia [`.env.example`](.env.example) como `.env` y rellena tus datos; si no creas `.env`, la aplicación funciona igualmente en local sin configuración extra.

---

### Opción 2 · Con Docker

1. Copia [`.env.example`](.env.example) a `.env` y cambia las contraseñas por las tuyas.
2. Levanta la aplicación:

```powershell
docker compose up -d --build
```

3. Abre **`http://localhost:8090`** en tu navegador o tablet.

---

## 🔑 Primer acceso

- **Primera vez que entras:** si aún no hay usuarios, aparecerá la pantalla para crear la **cuenta de administrador** y vincular su QR en la app autenticadora (con 6 códigos de recuperación de respaldo).
- **Alta de profesores:** una vez dentro como administrador, entra en **`Accesos`** para crear las cuentas de los profesores, reiniciar contraseñas/2FA, configurar los datos legales RGPD de tu autoescuela o revocar accesos en cualquier momento.
- **Seguridad:** consulta [SECURITY.md](SECURITY.md) si vas a publicar la aplicación en Internet con dominio propio y HTTPS.
