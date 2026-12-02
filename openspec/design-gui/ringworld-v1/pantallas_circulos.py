"""Pantallas de add-trade-circles (tarea 0.6): Socios, ámbito en Hilos y precio por círculo en Inventario."""
from _base import aviso_complemento, pagina

PANTALLAS = {}

# ---------------------------------------------------------------------------------------------------------
SOC_CSS = """
.circ-card{background:#fff;border:1px solid #E5E7EB;border-radius:8px;margin-bottom:16px;overflow:hidden}
.circ-hd{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid #F3F4F6;flex-wrap:wrap}
.circ-ico{width:32px;height:32px;border-radius:7px;background:rgba(184,146,74,.1);color:#B8924A;display:flex;align-items:center;justify-content:center;font-size:17px}
.circ-name{font-family:'Montserrat',sans-serif;font-weight:700;font-size:15px;color:#1B2537}
.circ-meta{font-size:12px;color:#6B7A99}
.circ-acts{margin-left:auto;display:flex;gap:8px}
.votos{display:flex;gap:6px;flex-wrap:wrap}
.voto{font-size:11px;padding:2px 8px;border-radius:10px;border:1px solid #E5E7EB;color:#6B7A99;display:inline-flex;gap:4px;align-items:center}
.voto.hecho{border-color:rgba(22,163,74,.25);color:#15803D;background:rgba(22,163,74,.05)}
.inv-card{background:#fff;border:1px solid #E5E7EB;border-radius:8px;padding:14px 18px;display:flex;align-items:center;gap:12px;margin-bottom:10px}
.inv-card .txt{flex:1;font-size:13px;color:#374151;line-height:1.5}
.inv-card .txt b{color:#1B2537}
.keyconf{font-family:'IBM Plex Mono',monospace;font-size:12px;background:#F8F9FB;border:1px solid #E5E7EB;border-radius:3px;padding:8px 10px;color:#1B2537;margin:8px 0 14px}
body.editor .solo-admin{display:none!important}
"""

SOC_HTML = """
<div class="mock">Solo maqueta · ver como <button class="act" onclick="rol('admin',this)">ADMIN</button><button onclick="rol('editor',this)">EDITOR</button></div>
<div class="pg-eyebrow">Círculos</div>
<div class="pg-title">Socios</div>
<div class="pg-sub">Tus círculos privados con otras empresas de Bearingworld.io. Dentro de cada círculo las empresas ven el precio que cada una cargó en su inventario y conversan en hilos propios del círculo.</div>

<div class="notice solo-admin"><i class="ti ti-key"></i><div>Ana López recibe la clave del círculo Norte</div></div>

<div class="table-toolbar solo-admin">
  <button class="btn-pri" onclick="openM('mCrear')"><i class="ti ti-plus"></i>Crear círculo</button>
  <button class="btn-sec" onclick="openM('mInvitar')"><i class="ti ti-mail-plus"></i>Invitar a una empresa</button>
</div>

<div class="sec-title">Pendiente de ti</div>
<div class="inv-card">
  <i class="ti ti-circles" style="font-size:20px;color:#B8924A"></i>
  <div class="txt"><b>Transmisiones Ibéricas SA</b> propone formar el círculo <b>«Sur»</b> con Rodamientos del Sur SL. Aceptar cuenta como tu voto a favor de las demás empresas fundadoras.</div>
  <button class="btn-pri solo-admin">Aceptar</button><button class="btn-sec solo-admin">Rechazar</button>
</div>
<div class="inv-card solo-admin">
  <i class="ti ti-key" style="font-size:20px;color:#B8924A"></i>
  <div class="txt"><b>Suministros Levante SL</b> ha sido admitida en «Norte». Tu empresa votó a favor: entrega la clave del círculo para que vea los precios.</div>
  <button class="btn-pri" onclick="openM('mClave')">Entregar la clave de Norte a Suministros Levante SL</button>
</div>

<div class="sec-title">Votaciones abiertas</div>
<div class="tbl-card" style="margin-bottom:8px">
<table>
<thead><tr><th>Tipo</th><th>Empresa</th><th>Círculo</th><th>Propuesta por</th><th>Han votado</th><th class="solo-admin">Tu voto</th></tr></thead>
<tbody>
<tr><td><span class="badge info">Admisión</span></td><td>Cojinetes Atlántico SL</td><td><span class="scope cir"><i class="ti ti-circles"></i>Norte</span></td><td>Rodamientos García SA</td>
<td><div class="votos"><span class="voto hecho"><i class="ti ti-check"></i>Rodamientos García SA</span><span class="voto">Rodamientos del Sur SL</span><span class="voto">Suministros Levante SL</span></div></td>
<td class="solo-admin"><button class="btn-pri" style="padding:5px 10px">Votar sí</button> <button class="btn-dng" style="padding:5px 10px">Votar no</button></td></tr>
</tbody></table></div>
<div class="hint" style="margin-bottom:6px">El sentido de cada voto no se muestra hasta que la votación se cierra. Un solo «no» la rechaza.</div>

<div class="sec-title">Tus círculos</div>
<div class="circ-card">
  <div class="circ-hd">
    <div class="circ-ico"><i class="ti ti-circles"></i></div>
    <div><div class="circ-name">Norte</div><div class="circ-meta">Desde 3-oct-2026 · 3 empresas</div></div>
    <span class="badge ok">Activo</span>
    <span class="badge ok">Tu suscripción al día hasta 2-oct-2027</span>
    <div class="circ-acts solo-admin"><button class="btn-sec" onclick="openM('mProponer')"><i class="ti ti-user-plus"></i>Proponer una empresa</button><button class="btn-dng" onclick="openM('mSalir')"><i class="ti ti-logout"></i>Salir del círculo</button></div>
  </div>
  <table>
  <thead><tr><th>Empresa</th><th>País</th><th>En el círculo</th><th>Pago</th><th>Desde</th><th class="solo-admin"></th></tr></thead>
  <tbody>
  <tr><td>Rodamientos del Sur SL <span class="muted">(tu empresa)</span></td><td><span class="badge neu">ES</span></td><td><span class="badge ok">Activa</span></td><td><span class="badge ok">Al día</span></td><td class="mono">3-oct-2026</td><td class="solo-admin"></td></tr>
  <tr><td>Rodamientos García SA</td><td><span class="badge neu">ES</span></td><td><span class="badge ok">Activa</span></td><td><span class="badge ok">Al día</span></td><td class="mono">3-oct-2026</td><td class="solo-admin"><button class="btn-sec" style="padding:4px 9px;font-size:12px" onclick="openM('mExpulsar')">Proponer expulsión</button></td></tr>
  <tr><td>Suministros Levante SL</td><td><span class="badge neu">ES</span></td><td><span class="badge ok">Activa</span></td><td><span class="badge warn">Suspendida · pago pendiente</span></td><td class="mono">20-nov-2026</td><td class="solo-admin"><button class="btn-sec" style="padding:4px 9px;font-size:12px" onclick="openM('mExpulsar')">Proponer expulsión</button></td></tr>
  </tbody></table>
</div>

<div class="circ-card">
  <div class="circ-hd">
    <div class="circ-ico"><i class="ti ti-circles"></i></div>
    <div><div class="circ-name">Centro</div><div class="circ-meta">Desde 12-sep-2026 · 2 empresas</div></div>
    <span class="badge ok">Activo</span>
    <span class="badge ok">Tu suscripción al día hasta 11-sep-2027</span>
    <div class="circ-acts solo-admin"><button class="btn-sec" onclick="openM('mProponer')"><i class="ti ti-user-plus"></i>Proponer una empresa</button><button class="btn-dng" onclick="openM('mSalir')"><i class="ti ti-logout"></i>Salir del círculo</button></div>
  </div>
  <table>
  <thead><tr><th>Empresa</th><th>País</th><th>En el círculo</th><th>Pago</th><th>Desde</th><th class="solo-admin"></th></tr></thead>
  <tbody>
  <tr><td>Rodamientos del Sur SL <span class="muted">(tu empresa)</span></td><td><span class="badge neu">ES</span></td><td><span class="badge ok">Activa</span></td><td><span class="badge ok">Al día</span></td><td class="mono">12-sep-2026</td><td class="solo-admin"></td></tr>
  <tr><td>Rodamientos García SA</td><td><span class="badge neu">ES</span></td><td><span class="badge ok">Activa</span></td><td><span class="badge ok">Al día</span></td><td class="mono">12-sep-2026</td><td class="solo-admin"></td></tr>
  </tbody></table>
</div>

<div class="circ-card">
  <div class="circ-hd">
    <div class="circ-ico"><i class="ti ti-circles"></i></div>
    <div><div class="circ-name">Sur</div><div class="circ-meta">Propuesto por Transmisiones Ibéricas SA · caduca el 31-dic-2026 si no se forma</div></div>
    <span class="badge neu">Formándose</span>
  </div>
  <table>
  <thead><tr><th>Empresa</th><th>País</th><th>En el círculo</th><th>Pago</th><th>Desde</th></tr></thead>
  <tbody>
  <tr><td>Transmisiones Ibéricas SA</td><td><span class="badge neu">PT</span></td><td><span class="badge ok">Activa</span></td><td><span class="badge ok">Al día</span></td><td class="mono">1-dic-2026</td></tr>
  <tr><td>Rodamientos del Sur SL <span class="muted">(tu empresa)</span></td><td><span class="badge neu">ES</span></td><td><span class="badge info">Propuesta</span></td><td class="muted">—</td><td class="muted">—</td></tr>
  </tbody></table>
</div>

<div class="circ-card">
  <div class="circ-hd">
    <div class="circ-ico" style="background:#F1F3F6;color:#9BA4B0"><i class="ti ti-circles"></i></div>
    <div><div class="circ-name" style="color:#6B7A99">Este</div><div class="circ-meta">Disuelto el 14-nov-2026 · sus hilos quedan en solo lectura</div></div>
    <span class="badge neu">Disuelto</span>
  </div>
</div>

<div class="modal-overlay" id="mCrear"><div class="modal">
  <div class="modal-title">Crear círculo</div>
  <div class="modal-body">El círculo se activa cuando al menos otra empresa acepta y las dos tenéis la suscripción del círculo al día.</div>
  <div class="field"><label class="lbl">Nombre del círculo</label><input class="inp" maxlength="60" placeholder="Norte"></div>
  <div class="field"><label class="lbl">Empresas que propones</label><input class="inp" placeholder="Busca por nombre en el directorio"><div class="hint" style="margin-top:6px">Puedes proponer varias. Si no está en Bearingworld.io, invítala.</div></div>
  <div class="modal-actions"><button class="btn-sec" onclick="closeM('mCrear')">Cancelar</button><button class="btn-pri">Crear y proponer</button></div>
</div></div>

<div class="modal-overlay" id="mInvitar"><div class="modal">
  <div class="modal-title">Invitar a una empresa</div>
  <div class="modal-body">Para una empresa que aún no está en Bearingworld.io. Recibirá un enlace de alta; primero aprueba su registro el administrador de la plataforma y después vota el círculo.</div>
  <div class="field"><label class="lbl">Nombre de la empresa</label><input class="inp" maxlength="120" placeholder="Cojinetes Atlántico SL"></div>
  <div class="field"><label class="lbl">Email de contacto</label><input class="inp" type="email" placeholder="compras@empresa.com"></div>
  <div class="field"><label class="lbl">Círculo</label><select class="inp"><option>Norte</option></select></div>
  <div class="modal-actions"><button class="btn-sec" onclick="closeM('mInvitar')">Cancelar</button><button class="btn-pri">Enviar invitación</button></div>
</div></div>

<div class="modal-overlay" id="mProponer"><div class="modal">
  <div class="modal-title">Proponer una empresa en «Norte»</div>
  <div class="modal-body">Entra si votan a favor los administradores de todas las empresas activas del círculo. Un solo «no» la rechaza.</div>
  <div class="field"><label class="lbl">Empresa</label><input class="inp" placeholder="Busca por nombre en el directorio"></div>
  <div class="modal-actions"><button class="btn-sec" onclick="closeM('mProponer')">Cancelar</button><button class="btn-pri">Proponer</button></div>
</div></div>

<div class="modal-overlay" id="mExpulsar"><div class="modal">
  <div class="modal-title">Proponer expulsión</div>
  <div class="modal-body">La expulsión necesita el voto favorable de todas las demás empresas activas del círculo. Si sale adelante, la empresa pierde los hilos del círculo y la clave se renueva.</div>
  <div class="modal-actions"><button class="btn-sec" onclick="closeM('mExpulsar')">Cancelar</button><button class="btn-dng">Proponer expulsión</button></div>
</div></div>

<div class="modal-overlay" id="mSalir"><div class="modal">
  <div class="modal-title">Salir de «Norte»</div>
  <div class="modal-body">Tu empresa perderá las conversaciones de este círculo y dejará de ver los precios de las socias. Tus precios en este círculo se borran. Los pedidos del círculo se conservan. No se puede deshacer: para volver, el círculo tendría que admitiros de nuevo.</div>
  <div class="modal-actions"><button class="btn-sec" onclick="closeM('mSalir')">Cancelar</button><button class="btn-dng">Salir del círculo</button></div>
</div></div>

<div class="modal-overlay" id="mClave"><div class="modal">
  <div class="modal-title">Entregar la clave de Norte a Suministros Levante SL</div>
  <div class="modal-body">Con la clave, las personas de esta empresa verán los precios del círculo. Comprueba que es la empresa que votaste.</div>
  <div class="keyconf">Suministros Levante SL · ES · admitida en «Norte» el 20-nov-2026</div>
  <div class="field"><label class="lbl">Escribe el nombre de la empresa para confirmar</label><input class="inp" placeholder="Suministros Levante SL"></div>
  <div class="modal-actions"><button class="btn-sec" onclick="closeM('mClave')">Cancelar</button><button class="btn-pri">Entregar la clave</button></div>
</div></div>
"""

SOC_JS = """
function rol(r,btn){document.body.classList.toggle('editor',r==='editor');btn.parentElement.querySelectorAll('button').forEach(b=>b.classList.toggle('act',b===btn))}
"""


def soc():
    return pagina("SOC-01", "Socios", "Socios", SOC_HTML, SOC_CSS, SOC_JS, vera_sub="Agente de círculos",
                  vera_msgs=[("u", "¿Quién falta por votar la entrada de Cojinetes Atlántico?", "10:40"),
                             ("v", "En «Norte» han votado Rodamientos García SA. Faltan Rodamientos del Sur SL y Suministros Levante SL. ¿Quieres ir a la votación?", "10:40")])


PANTALLAS["SOC-01 · Socios v1.0.html"] = soc

# ---------------------------------------------------------------------------------------------------------
MSG1_CSS = """
.thread-list{background:white;border:1px solid #E5E7EB;border-radius:8px;overflow:hidden}
.thread-row{padding:14px 18px;border-bottom:1px solid #F8F9FB;cursor:pointer;display:grid;grid-template-columns:1fr auto;gap:4px 10px}
.thread-row:last-child{border-bottom:none}
.thread-row:hover{background:#F8F9FB}
.thread-top{display:flex;align-items:center;gap:8px}
.thread-org{font-size:14px;font-weight:500;color:#1B2537}
.thread-ts{font-family:'IBM Plex Mono',monospace;font-size:10px;color:#9BA4B0;text-align:right}
.thread-bot{display:flex;align-items:center;gap:8px;grid-column:1 / -1}
.thread-preview{font-size:12px;color:#6B7A99;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.state-badge{font-family:'IBM Plex Mono',monospace;font-size:9px;font-weight:500;text-transform:uppercase;letter-spacing:.05em;padding:2px 7px;border-radius:2px;white-space:nowrap}
.sb-abierto{background:rgba(107,122,153,.1);color:#6B7A99;border:1px solid rgba(107,122,153,.2)}
.sb-oferta{background:rgba(217,119,6,.08);color:#D97706;border:1px solid rgba(217,119,6,.2)}
.sb-acuerdo{background:rgba(22,163,74,.08);color:#16a34a;border:1px solid rgba(22,163,74,.2)}
.unread-badge{background:#2563EB;color:white;font-size:9px;font-weight:600;border-radius:8px;padding:1px 5px;min-width:16px;text-align:center}
.ro{font-family:'IBM Plex Mono',monospace;font-size:9px;text-transform:uppercase;color:#9BA4B0;display:inline-flex;gap:3px;align-items:center}
.thread-row.leido .thread-org{color:#6B7A99}
"""

MSG1_HTML = """
{aviso}
<div class="fantasma">Cabecera, aviso de cifrado y buscador de MSG-01 aprobada · sin cambios</div>
<div class="table-toolbar">
  <span class="hint">Ámbito</span><span class="nuevo-tag">Nuevo</span>
  <div class="chips"><button class="chip act" onclick="chip(this)">Todos</button><button class="chip" onclick="chip(this)">Mercado</button><button class="chip" onclick="chip(this)">Norte</button><button class="chip" onclick="chip(this)">Centro</button></div>
</div>
<div class="thread-list">
  <div class="thread-row"><div class="thread-top"><span class="thread-org">Rodamientos García SA</span><span class="scope cir"><i class="ti ti-circles"></i>Norte</span><span class="nuevo-tag">Nuevo</span><span class="unread-badge">2</span></div><div class="thread-ts">10:12</div>
    <div class="thread-bot"><span class="thread-preview">6205-2RS · SKF — Oferta recibida</span><span class="state-badge sb-oferta">Con oferta pendiente</span></div></div>
  <div class="thread-row"><div class="thread-top"><span class="thread-org">Rodamientos García SA</span><span class="scope mkt">Mercado</span></div><div class="thread-ts">ayer</div>
    <div class="thread-bot"><span class="thread-preview">Conversación general</span><span class="state-badge sb-abierto">Abierto</span></div></div>
  <div class="thread-row"><div class="thread-top"><span class="thread-org">Transmisiones Ibéricas SA</span><span class="scope mkt">Mercado</span></div><div class="thread-ts">28-nov</div>
    <div class="thread-bot"><span class="thread-preview">NU 2210 ECP · SKF — Acuerdo alcanzado</span><span class="state-badge sb-acuerdo">Acuerdo alcanzado</span></div></div>
  <div class="thread-row leido"><div class="thread-top"><span class="thread-org">Cojinetes del Ebro SL</span><span class="scope cir"><i class="ti ti-circles"></i>Este</span><span class="ro"><i class="ti ti-lock"></i>Solo lectura</span><span class="nuevo-tag">Nuevo</span></div><div class="thread-ts">12-nov</div>
    <div class="thread-bot"><span class="thread-preview">32210 · Timken — Conversación general</span><span class="state-badge sb-abierto">Abierto</span></div></div>
</div>
<div class="fantasma">Paginación de MSG-01 aprobada · sin cambios</div>
""".replace("{aviso}", aviso_complemento(
    "MSG-01 · MSG v1.0.html",
    "una etiqueta de ámbito en cada hilo (Mercado o el nombre del círculo), el filtro por ámbito y la marca "
    "«Solo lectura» en los hilos de un círculo del que la empresa salió. La misma pareja de empresas puede tener "
    "un hilo de mercado y uno por círculo"))


def msg1():
    return pagina("MSG-01-C", "Complemento de Hilos", "Hilos", MSG1_HTML, MSG1_CSS)


PANTALLAS["MSG-01-C · Complemento de Hilos v1.0.html"] = msg1

# ---------------------------------------------------------------------------------------------------------
MSG2_CSS = """
.breadcrumb{font-family:'IBM Plex Mono',monospace;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#6B7A99;margin:4px 0 0}
.thread-hdr{display:flex;align-items:center;gap:10px;padding:10px 0 12px;border-bottom:1px solid #E5E7EB;flex-wrap:wrap}
.org-link{font-family:'Montserrat',sans-serif;font-size:18px;font-weight:700;color:#2563EB;cursor:pointer}
.seg{display:inline-flex;border:1px solid #D1D5DB;border-radius:4px;overflow:hidden}
.seg-lbl{font-size:12px;color:#6B7A99;margin-left:auto}
.seg button{padding:6px 12px;font-family:inherit;font-size:12px;font-weight:500;background:#fff;border:none;border-right:1px solid #D1D5DB;color:#6B7A99;cursor:pointer;display:inline-flex;align-items:center;gap:5px}
.seg button:last-child{border-right:none}
.seg button.act{background:#1B2537;color:#fff}
.seg button .dot{width:6px;height:6px;border-radius:50%;background:#2563EB}
.input-area{padding:12px 0;border-top:1px solid #E5E7EB}
.input-row{display:flex;gap:8px;align-items:flex-end}
.msg-textarea{flex:1;padding:10px 12px;border-radius:7px;border:1px solid #D1D5DB;background:white;font-family:inherit;font-size:14px;color:#1B2537;resize:none;outline:none;min-height:38px}
.msg-textarea::placeholder{color:#9BA4B0}
.btn-send{width:36px;height:36px;background:#2563EB;border:none;border-radius:7px;color:white;font-size:16px;cursor:pointer}
.ro-banner{display:none;margin:12px 0 0}
body.ro .ro-banner{display:flex}
body.ro .input-area{display:none}
"""

MSG2_HTML = """
{aviso}
<div class="mock">Solo maqueta · <button class="act" onclick="ro(false,this)">Hilo activo</button><button onclick="ro(true,this)">Hilo de un círculo del que saliste</button></div>
<div class="breadcrumb">Hilos <span>/</span> Rodamientos García SA</div>
<div class="thread-hdr">
  <span class="org-link">Rodamientos García SA</span><span class="badge neu">ES</span>
  <span class="seg-lbl">Ámbito <span class="nuevo-tag">Nuevo</span></span>
  <div class="seg" role="tablist" aria-label="Ámbito del hilo">
    <button onclick="seg(this)">Mercado</button>
    <button class="act" onclick="seg(this)"><i class="ti ti-circles"></i>Norte<span class="dot" title="Sin leer"></span></button>
    <button onclick="seg(this)"><i class="ti ti-circles"></i>Centro</button>
  </div>
</div>
<div class="notice ro-banner"><i class="ti ti-lock"></i><div>Tu empresa ya no está en el círculo «Este». Puedes leer este hilo pero no escribir en él. <span class="nuevo-tag">Nuevo</span></div></div>
<div class="fantasma">Pestañas Mensajes, Soy cliente y Soy proveedor y su contenido, de MSG-02 aprobada · sin cambios</div>
<div class="input-area"><div class="input-row"><textarea class="msg-textarea" rows="1" placeholder="Escribe a Rodamientos García SA en el círculo «Norte»"></textarea><button class="btn-send" aria-label="Enviar">→</button></div>
<div class="hint" style="margin-top:6px">El texto de ayuda del campo dice el ámbito <span class="nuevo-tag">Nuevo</span></div></div>
""".replace("{aviso}", aviso_complemento(
    "MSG-02 · MSG v1.0.html",
    "el selector de ámbito en la cabecera (Mercado y un botón por cada círculo que las dos empresas comparten; "
    "cada botón abre un hilo distinto, con un punto si tiene algo sin leer), el aviso de solo lectura cuando la "
    "empresa salió del círculo y el ámbito en el texto de ayuda del campo de escribir"))

MSG2_JS = """
function seg(b){b.parentElement.querySelectorAll('button').forEach(x=>x.classList.toggle('act',x===b))}
function ro(on,b){document.body.classList.toggle('ro',on);b.parentElement.querySelectorAll('button').forEach(x=>x.classList.toggle('act',x===b))}
"""


def msg2():
    return pagina("MSG-02-C", "Complemento del hilo", "Hilos", MSG2_HTML, MSG2_CSS, MSG2_JS)


PANTALLAS["MSG-02-C · Complemento del hilo v1.0.html"] = msg2

# ---------------------------------------------------------------------------------------------------------
INV_CSS = """
.price{font-family:'IBM Plex Mono',monospace;font-size:12px;color:#1B2537;white-space:nowrap}
.price-none{font-size:12px;color:#9BA4B0}
th.grupo{text-align:center;border-bottom:1px solid #E5E7EB;color:#8A6A2E;background:rgba(184,146,74,.06)}
th.sub{background:rgba(184,146,74,.06)}
.edit-row{display:grid;grid-template-columns:minmax(0,1fr) 140px 90px;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid #F3F4F6}
.edit-row:last-child{border-bottom:none}
.edit-circ{font-size:13px;color:#1B2537;font-weight:500;display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;min-width:0}
.breadcrumb{font-family:'IBM Plex Mono',monospace;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#6B7A99;margin-bottom:10px}
.breadcrumb a{color:#2563EB;cursor:pointer}
.aud-card{background:#fff;border:1px solid #E5E7EB;border-radius:6px;padding:14px 18px;margin-bottom:16px}
.aud-t{font-family:'Montserrat',sans-serif;font-weight:600;font-size:13px;color:#1B2537;margin-bottom:4px}
.aud-row{display:flex;align-items:center;gap:12px;padding:9px 0;border-bottom:1px solid #F3F4F6;font-size:13px;color:#374151}
.aud-row:last-of-type{border-bottom:none}
.aud-name{display:flex;align-items:center;gap:8px;min-width:170px;font-weight:500;color:#1B2537}
.aud-row .seg{margin-left:auto}
.seg{display:inline-flex;border:1px solid #D1D5DB;border-radius:4px;overflow:hidden}
.seg button{padding:6px 12px;font-family:inherit;font-size:12px;font-weight:500;background:#fff;border:none;border-right:1px solid #D1D5DB;color:#6B7A99;cursor:pointer}
.seg button:last-child{border-right:none}
.seg button.act{background:#1B2537;color:#fff}
.sum-card{background:#fff;border:1px solid #E5E7EB;border-radius:6px;padding:14px 18px;margin-bottom:16px}
.sum{font-size:13px}
.sum th{background:none;padding:6px 10px}
.sum td{padding:8px 10px}
.empty{text-align:center;padding:42px 14px;color:#6B7A99}
.empty .ti{font-size:22px;color:#9BA4B0}
.pager{font-size:12px;color:#6B7A99;margin-top:8px;text-align:right}
"""

INV_HTML = """
<div class="breadcrumb"><a>Inventario</a> <span>/</span> Precios para socios</div>
<div class="pg-eyebrow">Inventario</div>
<div class="pg-title">Precios para socios</div>
<div class="pg-sub">Aquí pones la tarifa de cada uno de tus círculos: un precio por referencia y marca, que solo ven las empresas de ese círculo. El precio no va en tu fichero de stock: aunque recargues el stock cada día o una referencia se quede sin existencias, la tarifa se conserva. Se cifra en tu navegador: Bearingworld.io no lo ve. El resto del mercado ve tus líneas sin precio, como hoy.</div>
<div class="notice"><i class="ti ti-refresh"></i><div>El círculo «Centro» está renovando su clave. Hasta que termine no se pueden escribir precios en «Centro».</div></div>

<div class="aud-card">
  <div class="aud-t">Qué ve cada uno de tu inventario</div>
  <div class="aud-row"><div class="aud-name"><i class="ti ti-world" style="color:#6B7A99"></i>Mercado</div><span class="hint">Las líneas «Solo socios» nunca salen en el mercado.</span><div class="seg"><button class="act" onclick="seg(this)">Todo menos «Solo socios»</button><button onclick="seg(this)">Nada</button></div></div>
  <div class="aud-row"><div class="aud-name"><i class="ti ti-circles" style="color:#B8924A"></i>Círculo Norte</div><div class="seg"><button class="act" onclick="seg(this)">Todo mi inventario</button><button onclick="seg(this)">Solo lo de su tarifa</button></div></div>
  <div class="aud-row"><div class="aud-name"><i class="ti ti-circles" style="color:#B8924A"></i>Círculo Centro</div><div class="seg"><button onclick="seg(this)">Todo mi inventario</button><button class="act" onclick="seg(this)">Solo lo de su tarifa</button></div></div>
  <div class="hint" style="margin-top:6px">Solo el administrador de tu empresa cambia estos ajustes.</div>
</div>

<div class="sum-card">
  <div class="aud-t">Tus tarifas</div>
  <table class="sum">
  <thead><tr><th>Círculo</th><th class="num">Con precio</th><th class="num">Pendientes</th><th class="num">En tarifa, sin stock</th><th>Última carga</th></tr></thead>
  <tbody>
  <tr><td><i class="ti ti-circles" style="color:#B8924A"></i> Norte</td><td class="num">12.480</td><td class="num">0</td><td class="num">214</td><td>28-nov-2026 · María López</td></tr>
  <tr><td><i class="ti ti-circles" style="color:#B8924A"></i> Centro</td><td class="num">9.020</td><td class="num"><span class="badge warn">9.020</span></td><td class="num">87</td><td>15-nov-2026 · Juan Martínez</td></tr>
  </tbody></table>
</div>

<div class="table-toolbar">
  <div class="chips"><button class="chip" onclick="ver(this)">Sin precio en algún círculo</button><button class="chip" onclick="ver(this)">Pendientes</button><button class="chip" onclick="ver(this)">En tarifa, sin stock</button><button class="chip" onclick="ver(this)">Solo socios</button></div>
  <div class="tbar-right"><div class="srch"><input id="q" placeholder="Busca una referencia o marca" onkeydown="if(event.key==='Enter')ver()"><i class="ti ti-x borrar" onclick="vaciar()"></i><i class="ti ti-search lupa" onclick="ver()"></i></div><button class="btn-sec"><i class="ti ti-download"></i>Descargar tarifa</button><button class="btn-pri" onclick="openM('mImportar')"><i class="ti ti-upload"></i>Importar tarifa</button></div>
</div>
<div class="tbl-card"><table>
<thead>
<tr><th rowspan="2">Referencia</th><th rowspan="2">Marca</th><th rowspan="2" class="num">Cantidad</th><th rowspan="2">Estado</th><th rowspan="2">Solo socios</th><th colspan="2" class="grupo">Precio para socios</th><th rowspan="2"></th></tr>
<tr><th class="num sub">Círculo Norte</th><th class="num sub">Círculo Centro</th></tr>
</thead>
<tbody id="vacia"><tr><td colspan="8" class="empty"><i class="ti ti-search"></i><div>Busca una referencia o marca, o elige un filtro de arriba.</div><div class="hint">No se muestra nada hasta entonces: los precios solo se descifran en tu navegador cuando los pides.</div></td></tr></tbody>
<tbody id="filas" style="display:none">
<tr><td class="ref-code">6205-2RS</td><td><span class="badge brand">SKF</span></td><td class="num">120</td><td><span class="badge ok">Publicada</span></td><td><button class="toggle" onclick="this.classList.toggle('on')" aria-label="Solo socios"></button></td><td class="num"><span class="price">4,85 EUR</span> <i class="ti ti-lock lock"></i></td><td class="num"><span class="badge warn">Pendiente</span></td><td><button class="btn-sec" style="padding:4px 9px;font-size:12px" onclick="openM('mPrecio')">Editar</button></td></tr>
<tr><td class="ref-code">6205-2RS</td><td><span class="badge brand">SKF</span></td><td class="num">40</td><td><span class="badge ok">Publicada · PT</span></td><td><button class="toggle" onclick="this.classList.toggle('on')" aria-label="Solo socios"></button></td><td class="num"><span class="price">4,85 EUR</span> <i class="ti ti-lock lock"></i></td><td class="num"><span class="badge warn">Pendiente</span></td><td><button class="btn-sec" style="padding:4px 9px;font-size:12px" onclick="openM('mPrecio')">Editar</button></td></tr>
<tr><td class="ref-code">6205-2Z</td><td><span class="badge brand">SKF</span></td><td class="num">0</td><td><span class="badge neu">Sin stock</span></td><td></td><td class="num"><span class="price">5,10 EUR</span> <i class="ti ti-lock lock"></i></td><td class="num"><span class="badge warn">Pendiente</span></td><td><button class="btn-sec" style="padding:4px 9px;font-size:12px" onclick="openM('mPrecio')">Editar</button></td></tr>
</tbody></table></div>
<div class="pager" id="pager" style="display:none">3 resultados para «6205» · página 1 de 1</div>
<div class="hint" style="margin-top:10px">El precio va por referencia y marca: vale para todos tus almacenes y se conserva aunque la referencia se quede sin stock. «Pendiente»: el precio espera a que el círculo termine de renovar su clave. «Descargar tarifa» genera en tu navegador un fichero con el mismo formato que se importa, para corregirlo en Excel. Una empresa que comparte varios círculos contigo ve el precio de cada uno y elige en cuál pide. El fichero de stock y el correo de ingestión descartan cualquier columna de precio.</div>

<div class="modal-overlay" id="mPrecio"><div class="modal">
  <div class="modal-title">Precios para socios de 6205-2RS · SKF</div>
  <div class="modal-body">Un precio por círculo, para esta referencia y marca en todos tus almacenes. Se cifra en tu navegador antes de salir; Bearingworld.io no lo ve.</div>
  <div class="edit-row"><div class="edit-circ"><i class="ti ti-circles" style="color:#B8924A"></i>Círculo Norte</div><input class="inp" placeholder="0,00"><select class="inp"><option>EUR</option><option>USD</option></select></div>
  <div class="edit-row"><div class="edit-circ"><i class="ti ti-circles" style="color:#B8924A"></i>Círculo Centro <span class="badge warn">Precio pendiente de actualizar</span></div><input class="inp" placeholder="0,00" disabled><select class="inp" disabled><option>EUR</option></select></div>
  <div class="hint" style="margin-top:10px">Déjalo vacío para no mostrar precio en ese círculo: sus empresas verán «Sin precio en este círculo».</div>
  <div class="modal-actions"><button class="btn-sec" onclick="closeM('mPrecio')">Cancelar</button><button class="btn-pri">Guardar precios</button></div>
</div></div>

<div class="modal-overlay" id="mImportar"><div class="modal">
  <div class="modal-title">Importar tarifa</div>
  <div class="modal-body">Un fichero con «Referencia», «Marca» y precio. No lleva cantidades: el stock se carga en Inventario.</div>
  <div class="field"><div class="radio-opt checked" onclick="radio(this)"><i class="ti ti-columns"></i>Una columna por círculo («Precio · Norte», «Precio · Centro»)</div><div class="radio-opt" onclick="radio(this)"><i class="ti ti-file"></i>Un fichero para un solo círculo<select class="inp" style="width:130px;margin-left:auto;padding:5px 8px"><option>Norte</option><option>Centro</option></select></div></div>
  <div class="field"><div class="radio-opt checked" onclick="radio(this)">Añadir y actualizar: lo que no viene en el fichero se queda como está</div><div class="radio-opt" onclick="radio(this)">Reemplazar la tarifa: lo que no viene en el fichero se queda sin precio en ese círculo</div></div>
  <div class="hint">Una columna de precio sin círculo no se acepta: no hay precio de mercado.</div>
  <div class="modal-actions"><button class="btn-sec" onclick="closeM('mImportar')">Cancelar</button><button class="btn-pri"><i class="ti ti-upload"></i>Elegir fichero</button></div>
</div></div>

<script>
function seg(b){[...b.parentNode.children].forEach(x=>x.classList.remove('act'));b.classList.add('act')}
function ver(ch){[...document.querySelectorAll('.chips .chip')].forEach(x=>x.classList.remove('act'));if(ch){[...ch.parentNode.children].forEach(x=>x.classList.remove('act'));ch.classList.add('act')}document.getElementById('vacia').style.display='none';document.getElementById('filas').style.display='';var p=document.getElementById('pager');p.textContent=ch?('3 resultados en «'+ch.textContent+'» · página 1 de 1'):('3 resultados para «'+(document.getElementById('q').value||'6205')+'» · página 1 de 1');p.style.display=''}
function vaciar(){document.getElementById('q').value='';document.querySelectorAll('.chips .chip').forEach(x=>x.classList.remove('act'));document.getElementById('vacia').style.display='';document.getElementById('filas').style.display='none';document.getElementById('pager').style.display='none'}
function radio(o){[...o.parentNode.children].forEach(x=>x.classList.remove('checked'));o.classList.add('checked')}
</script>
"""


def inv():
    return pagina("INV-08", "Precios para socios", "Inventario", INV_HTML, INV_CSS)


PANTALLAS["INV-08 · Precios para socios v1.0.html"] = inv

# ---------------------------------------------------------------------------------------------------------
INVC_HTML = """
{aviso}
<div class="fantasma">Cabecera, tarjetas de resumen, canales de carga y visibilidad de INV-01 aprobada · sin cambios</div>
<div class="table-toolbar">
  <div class="chips"><div class="chip act">Todos</div><div class="chip">Publicados</div><div class="chip">Desactualizados (34)</div><div class="chip">Archivados</div></div>
  <div class="tbar-right">
    <button class="btn-sec"><i class="ti ti-circles" style="color:#B8924A"></i>Precios para socios</button><span class="nuevo-tag">Nuevo</span>
    <button class="btn-pri"><i class="ti ti-upload"></i>Subir nuevo inventario</button>
  </div>
</div>
<div class="fantasma">Tabla y paginación de INV-01 aprobada · sin cambios</div>
""".replace("{aviso}", aviso_complemento(
    "INV-01 · INV v1.0.html",
    "un botón «Precios para socios» en la barra de la tabla, que abre la pantalla nueva INV-08 (tarifas de cada "
    "círculo y qué ve de tu inventario el mercado y cada círculo). Solo aparece si la empresa está en algún círculo "
    "activo. La subida de stock no cambia: el fichero no lleva precio y, si trae una columna de precio, el resumen "
    "dice que se ha descartado y que el precio se carga en «Precios para socios»"))


def invc():
    return pagina("INV-01-C", "Complemento de Inventario", "Inventario", INVC_HTML)


PANTALLAS["INV-01-C · Complemento de Inventario v1.0.html"] = invc
