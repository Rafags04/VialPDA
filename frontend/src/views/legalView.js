import { esc } from './helpers.js';

const DEFAULT_COOKIES = [
  {
    name: 'pda_session',
    kind: 'Cookie técnica (HttpOnly)',
    owner: 'Propia',
    purpose: 'Mantener la sesión autenticada del evaluador y proteger frente a ataques CSRF.',
    duration: '1 día',
    exempt: true
  },
  {
    name: 'simulador_pda_wake_lock',
    kind: 'Almacenamiento local (localStorage)',
    owner: 'Propia',
    purpose: 'Recordar la preferencia de mantener la pantalla encendida durante un examen práctico.',
    duration: 'Persistente en el dispositivo',
    exempt: true
  },
  {
    name: 'simulador_pda_cookie_notice_v1',
    kind: 'Almacenamiento local (localStorage)',
    owner: 'Propia',
    purpose: 'Recordar que se ha leído el aviso informativo de cookies técnicas.',
    duration: 'Persistente en el dispositivo',
    exempt: true
  },
  {
    name: 'simulador_pda_theme',
    kind: 'Almacenamiento local (localStorage)',
    owner: 'Propia',
    purpose: 'Recordar la preferencia de modo claro u oscuro para conducción nocturna.',
    duration: 'Persistente en el dispositivo',
    exempt: true
  }
];

function effectiveLegal(model) {
  const info = model.state.legalInfo || {};
  const legal = info.legal || {};
  return {
    entityName: legal.entityName || 'Autoescuela (Configurar titular en Accesos → Protección de Datos)',
    nif: legal.nif || 'Pendiente de configurar',
    address: legal.address || 'Pendiente de configurar',
    email: legal.email || '',
    dpoContact: legal.dpoContact || '',
    retentionMonths: Number(legal.retentionMonths || 24),
    cookies: Array.isArray(info.cookies) && info.cookies.length ? info.cookies : DEFAULT_COOKIES
  };
}

export function legalFooterHtml(model) {
  const state = model.state;
  if (state.screen === 'sheet' || state.authStatus === 'checking') {
    return '';
  }

  return `
    <footer class="legal-footer no-print" aria-label="Información legal y protección de datos">
      <div class="legal-footer-links">
        <button type="button" class="legal-link-btn" data-action="open-legal" data-tab="aviso">Aviso Legal</button>
        <span aria-hidden="true">·</span>
        <button type="button" class="legal-link-btn" data-action="open-legal" data-tab="privacidad">Privacidad (RGPD)</button>
        <span aria-hidden="true">·</span>
        <button type="button" class="legal-link-btn" data-action="open-legal" data-tab="cookies">Cookies técnicas</button>
      </div>
      <div class="legal-footer-meta">
        VialPDA · Herramienta privada de evaluación vial · Sin cookies publicitarias ni indexación en buscadores
      </div>
    </footer>
  `;
}

export function cookieNoticeBannerHtml(model) {
  if (model.state.cookieNoticeDismissed || model.state.authStatus === 'checking') {
    return '';
  }

  return `
    <aside class="cookie-banner no-print" role="region" aria-label="Aviso de cookies técnicas">
      <div class="cookie-banner-text">
        <strong>Uso de cookies técnicas:</strong> Esta aplicación utiliza únicamente una cookie técnica de sesión (<code class="mono">HttpOnly</code>) y almacenamiento local estrictamente necesarios para la autenticación y seguridad CSRF. No emplea cookies analíticas, publicitarias ni de terceros.
      </div>
      <div class="cookie-banner-actions">
        <button type="button" class="t-btn" data-action="open-legal" data-tab="cookies">Política de cookies</button>
        <button type="button" class="t-btn t-btn-primary" data-action="dismiss-cookie-notice">Entendido</button>
      </div>
    </aside>
  `;
}

function legalTabContentHtml(tab, data) {
  if (tab === 'aviso') {
    return `
      <div class="legal-section">
        <h3>1. Titularidad de la aplicación (Art. 10 LSSI-CE)</h3>
        <dl class="legal-dl">
          <div><dt>Titular / Responsable</dt><dd>${esc(data.entityName)}</dd></div>
          <div><dt>NIF / CIF</dt><dd>${esc(data.nif)}</dd></div>
          <div><dt>Domicilio</dt><dd>${esc(data.address)}</dd></div>
          <div><dt>Correo de contacto</dt><dd>${data.email ? esc(data.email) : 'Pendiente de configurar'}</dd></div>
        </dl>
      </div>
      <div class="legal-section">
        <h3>2. Naturaleza y acceso restringido</h3>
        <p><strong>VialPDA</strong> es una herramienta profesional interna de evaluación práctica para el Permiso de Conducción B. Su acceso está restringido exclusivamente al profesorado y personal autorizado de la autoescuela mediante credenciales nominales y verificación en dos pasos (2FA).</p>
        <p>Queda prohibido el acceso no autorizado, la extracción masiva de expedientes o el uso de la información fuera de la finalidad formativa y administrativa de la autoescuela.</p>
      </div>
      <div class="legal-section">
        <h3>3. Propiedad intelectual y seguridad</h3>
        <p>El acceso a la aplicación está protegido frente a indexación en motores de búsqueda (<code class="mono">robots.txt</code> y cabecera <code class="mono">X-Robots-Tag: noindex, nofollow</code>) y restringido por políticas de red e integridad de sesión.</p>
      </div>
    `;
  }

  if (tab === 'cookies') {
    return `
      <div class="legal-section">
        <h3>1. ¿Qué cookies utiliza esta aplicación?</h3>
        <p>De conformidad con el artículo 22.2 de la LSSI-CE (Ley 34/2002) y la Guía sobre el uso de cookies de la AEPD, esta aplicación <strong>únicamente utiliza cookies técnicas y almacenamiento local estrictamente necesarios</strong> para prestar el servicio solicitado y proteger la sesión frente a ataques CSRF. Por su naturaleza técnica, están exentas de consentimiento publicitario, sin perjuicio del presente deber de transparencia.</p>
        <p><strong>Cero rastreo:</strong> No se instalan cookies analíticas, de preferencias comerciales, publicitarias ni de terceros.</p>
      </div>
      <div class="legal-section">
        <h3>2. Inventario exacto de cookies y almacenamiento local</h3>
        <div class="legal-table-wrap">
          <table class="legal-table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Tipo</th>
                <th>Titular</th>
                <th>Finalidad</th>
                <th>Duración</th>
              </tr>
            </thead>
            <tbody>
              ${data.cookies.map((c) => `
                <tr>
                  <td class="mono">${esc(c.name)}</td>
                  <td>${esc(c.kind)}</td>
                  <td>${esc(c.owner)}</td>
                  <td>${esc(c.purpose)}</td>
                  <td>${esc(c.duration)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
      <div class="legal-section">
        <h3>3. Gestión en el navegador</h3>
        <p>Puedes bloquear o eliminar cookies desde la configuración de tu navegador; ten en cuenta que deshabilitar la cookie técnica de sesión impedirá iniciar sesión en la aplicación.</p>
      </div>
    `;
  }

  return `
    <div class="legal-section">
      <h3>1. Responsable del tratamiento (Arts. 13 y 14 RGPD · LOPDGDD)</h3>
      <p><strong>Responsable:</strong> ${esc(data.entityName)} (${esc(data.nif)})${data.address ? ` · ${esc(data.address)}` : ''}.</p>
      ${data.email ? `<p><strong>Contacto para derechos RGPD:</strong> ${esc(data.email)}</p>` : ''}
      ${data.dpoContact ? `<p><strong>Delegado / Contacto de Protección de Datos:</strong> ${esc(data.dpoContact)}</p>` : ''}
    </div>
    <div class="legal-section">
      <h3>2. Finalidad, minimización y base jurídica</h3>
      <p>Los datos identificativos mínimos del alumnado (nombre y apellidos, teléfono, correo electrónico opcional, notas formativas y actas de simulacros prácticos del Permiso B) se tratan exclusivamente para el seguimiento pedagógico, evaluación de conducción y emisión de informes/actas solicitados por el alumno.</p>
      <p><strong>Base jurídica:</strong> Ejecución de la relación formativa/contractual de enseñanza vial (Art. 6.1.b RGPD) y cumplimiento de obligaciones administrativas docentes.</p>
    </div>
    <div class="legal-section">
      <h3>3. Plazo de conservación</h3>
      <p>Los expedientes se conservarán únicamente durante el tiempo necesario para la finalidad formativa y, como máximo, <strong>${data.retentionMonths} mes(es)</strong> desde la última actividad registrada, tras lo cual podrán purgarse de forma definitiva desde el panel de administración.</p>
    </div>
    <div class="legal-section">
      <h3>4. Destinatarios y transferencias internacionales</h3>
      <p>Los datos se alojan exclusivamente en la base de datos bajo control de la autoescuela. No se ceden datos a terceros ni se realizan transferencias internacionales de datos.</p>
    </div>
    <div class="legal-section">
      <h3>5. Medidas técnicas y organizativas (Art. 32 RGPD)</h3>
      <ul>
        <li>Autenticación obligatoria en dos pasos (2FA TOTP RFC 6238) con secretos cifrados (Fernet) y contraseñas robustas con hash <code class="mono">scrypt</code>.</li>
        <li>Control de acceso por roles (solo administración accede a gestión de usuarios, configuración legal, purga RGPD y copias completas) con revocación instantánea de sesión.</li>
        <li>Cookies de sesión <code class="mono">HttpOnly</code> + <code class="mono">SameSite=Strict</code>, protección CSRF y verificación estricta de origen (<code class="mono">Origin</code> / <code class="mono">Sec-Fetch-Site</code>).</li>
        <li>Cabeceras <code class="mono">Cache-Control: no-store, private</code> en la API y limpieza automática de memoria al cerrar sesión.</li>
      </ul>
    </div>
    <div class="legal-section">
      <h3>6. Derechos del interesado (ARSULIPO) y reclamaciones</h3>
      <p>El alumno puede ejercer sus derechos de <strong>Acceso, Rectificación, Supresión, Limitación, Portabilidad y Oposición</strong> ante el responsable indicado. La propia ficha del alumno dispone de exportación directa en formato estructurado JSON (<em>Portabilidad, Art. 20 RGPD</em>) y borrado definitivo en cascada de ficha y exámenes (<em>Supresión, Art. 17 RGPD</em>).</p>
      <p>Asimismo, tiene derecho a presentar una reclamación ante la <strong>Agencia Española de Protección de Datos (AEPD)</strong> en <code class="mono">https://www.aepd.es</code>.</p>
    </div>
  `;
}

export function legalModalHtml(model) {
  const activeTab = model.state.legalModalTab;
  if (!activeTab) return '';
  const data = effectiveLegal(model);
  const titleMap = {
    aviso: 'Aviso Legal (LSSI-CE)',
    privacidad: 'Política de Privacidad y Protección de Datos (RGPD)',
    cookies: 'Política de Cookies y Almacenamiento Local'
  };

  return `
    <div class="modal-backdrop no-print" data-action="close-legal"></div>
    <section class="dgt-modal modal-sheet-legal no-print" role="dialog" aria-modal="true" aria-labelledby="legal-modal-title">
      <div class="dgt-modal-bar">
        <span id="legal-modal-title">${esc(titleMap[activeTab] || titleMap.privacidad)}</span>
        <button type="button" class="modal-close-x" data-action="close-legal" aria-label="Cerrar aviso legal">×</button>
      </div>

      <div class="legal-tabs" role="tablist" aria-label="Documentación legal">
        <button type="button" class="legal-tab ${activeTab === 'aviso' ? 'is-active' : ''}" data-action="open-legal" data-tab="aviso" role="tab" aria-selected="${activeTab === 'aviso'}">Aviso Legal</button>
        <button type="button" class="legal-tab ${activeTab === 'privacidad' ? 'is-active' : ''}" data-action="open-legal" data-tab="privacidad" role="tab" aria-selected="${activeTab === 'privacidad'}">Privacidad (RGPD)</button>
        <button type="button" class="legal-tab ${activeTab === 'cookies' ? 'is-active' : ''}" data-action="open-legal" data-tab="cookies" role="tab" aria-selected="${activeTab === 'cookies'}">Cookies técnicas</button>
      </div>

      <div class="legal-modal-body">
        ${legalTabContentHtml(activeTab, data)}
      </div>
    </section>
  `;
}
