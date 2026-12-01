"""Pantallas de add-purchase-orders (tarea 0.6): Pedidos, ficha del pedido, Pedir y bloque del Panel."""
from _base import aviso_complemento, pagina

PANTALLAS = {}
AVISO = {"Pedidos": 2}

EST = {"curso": ("info", "En curso"), "ent": ("ok", "Entregado"), "can": ("neu", "Cancelado"), "dev": ("warn", "Devuelto")}


def est(k):
    c, t = EST[k]
    return f'<span class="badge {c}">{t}</span>'


# ---------------------------------------------------------------------------------------------------------
PED1_CSS = """
.flag{color:#DC2626;font-size:14px;vertical-align:middle}
.att{color:#6B7A99;font-size:14px}
.nuevo td:first-child{box-shadow:inset 3px 0 0 #2563EB}
.tbl-card{overflow-x:auto}
.tbl-card th,.tbl-card td{padding-left:8px;padding-right:8px}
.emp{display:flex;flex-direction:column;gap:3px;align-items:flex-start}
.tab .nuevos{font-size:10px;color:#2563EB;font-weight:600}
"""

FILAS_CLI = [
    ("PO-2026-0412", "Rodamientos García SA", ("Norte", True), "6205-2RS", "SKF", 40, "4,85 EUR", "194,00 EUR", "curso", "1-dic", "—", 1, True),
    ("PO-2026-0398", "Transmisiones Ibéricas SA", ("Mercado", False), "NU 2210 ECP", "SKF", 4, "151,00 EUR", "604,00 EUR", "ent", "24-nov", "ALB-88231", 2, False),
    ("—", "Rodamientos García SA", ("Norte", True), "6306-ZZ", "FAG", 12, "9,10 EUR", "109,20 EUR", "can", "20-nov", "—", 0, False),
]
FILAS_PRO = [
    ("PO-77-118", "Rodamientos García SA", ("Norte", True), "NU 2210 ECP", "SKF", 2, "148,20 EUR", "296,40 EUR", "curso", "1-dic", "—", 0, True),
    ("OC/2026/5521", "Cojinetes del Ebro SL", ("Mercado", False), "32210", "Timken", 10, "22,40 USD", "224,00 USD", "dev", "15-nov", "ALB-87990", 3, False),
]


def filas(fs, proveedor=False):
    out = []
    for i, (num, emp, (amb, cir), ref, marca, cant, precio, imp, e, fecha, envio, adj, nuevo) in enumerate(fs):
        ico = "<i class='ti ti-circles'></i>" if cir else ""
        scope = f'<span class="scope {"cir" if cir else "mkt"}">{ico}{amb}</span>'
        clip = f"<span class='att' title='Adjuntos'><i class='ti ti-paperclip'></i>{adj}</span>" if adj else ""
        envio_txt = f"<span class='muted' style='font-size:11px'>Envío {envio}</span>" if envio != "—" else ""
        flag = ' <i class="ti ti-alert-triangle flag" title="El precio no coincide con tu inventario"></i>' if proveedor and i == 0 else ""
        out.append(
            f'<tr class="clic{" nuevo" if nuevo else ""}"><td><div class="emp"><span class="mono">{num} {clip}</span>{envio_txt}</div></td><td><div class="emp">{emp}{scope}</div></td>'
            f'<td><span class="ref-code">{ref}</span> <span class="badge brand">{marca}</span></td><td class="num">{cant}</td>'
            f'<td class="num">{precio}{flag}</td><td class="num">{imp}</td><td>{est(e)}</td><td class="mono">{fecha}</td>'
            '</tr>')
    return "".join(out)


CABECERA = ('<thead><tr><th>Nº de pedido y envío</th><th>Empresa y ámbito</th><th>Referencia + Marca</th><th class="num">Cantidad</th>'
            '<th class="num sort">Precio <i class="ti ti-arrows-sort"></i></th><th class="num sort">Importe <i class="ti ti-arrows-sort"></i></th>'
            '<th>Estado</th><th class="sort">Fecha <i class="ti ti-arrow-down"></i></th></tr></thead>')

PED1_HTML = f"""
<div class="pg-eyebrow">Compras y ventas</div>
<div class="pg-title">Pedidos</div>
<div class="pg-sub">Cada pedido nace al aceptar una oferta o al pedir directamente a una socia de un círculo. Precio, transporte y plazo van cifrados: se ordenan y se suman en tu navegador.</div>
<div class="e2ee-bar"><i class="ti ti-lock"></i>Precios y adjuntos cifrados de extremo a extremo</div>
<div class="tabs">
  <button class="tab act" data-grp="p" data-key="c" onclick="tabs('p',this)">Soy cliente <span class="cnt">3</span></button>
  <button class="tab" data-grp="p" data-key="p" onclick="tabs('p',this)">Soy proveedor <span class="cnt">2</span><span class="nuevos">· 2 nuevos</span></button>
</div>
<div class="table-toolbar">
  <div class="chips"><button class="chip act" onclick="chip(this)">Todos</button><button class="chip" onclick="chip(this)">En curso</button><button class="chip" onclick="chip(this)">Entregado</button><button class="chip" onclick="chip(this)">Cancelado</button><button class="chip" onclick="chip(this)">Devuelto</button></div>
  <div class="tbar-right"><div class="srch"><input placeholder="Empresa, referencia o número"><i class="ti ti-x borrar"></i><i class="ti ti-search lupa"></i></div></div>
</div>
<div data-pane="p" data-key="c"><div class="tbl-card"><table>{CABECERA}<tbody>{filas(FILAS_CLI)}</tbody></table></div></div>
<div data-pane="p" data-key="p" style="display:none"><div class="tbl-card"><table>{CABECERA}<tbody>{filas(FILAS_PRO, proveedor=True)}</tbody></table></div>
<div class="hint" style="margin-top:8px"><i class="ti ti-alert-triangle" style="color:#DC2626"></i> Pedido que tu navegador ha marcado: ábrelo para ver el motivo.</div></div>
<div class="hint" style="margin-top:10px">La marca azul a la izquierda señala lo que la otra empresa ha creado o cambiado desde tu última visita.</div>
"""


def ped1():
    return pagina("PED-01", "Pedidos", "Pedidos", PED1_HTML, PED1_CSS, badges=AVISO, vera_sub="Agente de pedidos",
                  vera_msgs=[("u", "¿Qué pedidos tengo en curso con Rodamientos García?", "11:02"),
                             ("v", "Tienes uno en curso con Rodamientos García SA: 40 unidades de 6205-2RS · SKF, Nº de pedido PO-2026-0412, en el círculo «Norte».", "11:02"),
                             ("u", "¿Cuánto suman mis compras de este mes?", "11:03"),
                             ("v", "No tengo ese dato: los importes van cifrados y solo los ves tú. Puedes verlos en Pedidos o en el Panel.", "11:03")])


PANTALLAS["PED-01 · Pedidos v1.0.html"] = ped1

# ---------------------------------------------------------------------------------------------------------
PED2_CSS = """
.ped-grid{display:grid;grid-template-columns:1.4fr 1fr;gap:16px;align-items:start}
.card{background:#fff;border:1px solid #E5E7EB;border-radius:8px;padding:18px 20px;margin-bottom:16px}
.card-t{font-family:'Montserrat',sans-serif;font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:.07em;color:#6B7A99;margin-bottom:12px}
.kv{display:grid;grid-template-columns:150px 1fr;gap:8px 12px;font-size:13px}
.kv .k{color:#9BA4B0}
.kv .v{color:#374151;font-weight:500}
.kv .v.big{font-size:16px;color:#1B2537;font-weight:600;font-family:'IBM Plex Mono',monospace}
.numrow{display:grid;grid-template-columns:150px 1fr auto;gap:10px;align-items:center;margin-bottom:10px}
.numrow .k{font-size:13px;color:#9BA4B0}
.acts{display:flex;gap:8px;flex-wrap:wrap}
.att-row{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid #F3F4F6;font-size:13px}
.att-row:last-child{border-bottom:none}
.att-row .n{flex:1;color:#1B2537}
.att-row .m{font-size:11px;color:#9BA4B0;font-family:'IBM Plex Mono',monospace}
.ev{display:flex;gap:10px;padding:8px 0;border-bottom:1px solid #F3F4F6;font-size:12px}
.ev:last-child{border-bottom:none}
.ev .t{font-family:'IBM Plex Mono',monospace;color:#9BA4B0;width:92px;flex-shrink:0}
.ev .d{color:#374151}
.hdr{display:flex;align-items:center;gap:10px;margin-bottom:6px;flex-wrap:wrap}
body.cli .solo-pro{display:none!important}
body:not(.cli) .solo-cli{display:none!important}
"""

PED2_HTML = """
<div class="mock">Solo maqueta · ver como <button onclick="lado('cli',this)">Cliente</button><button class="act" onclick="lado('pro',this)">Proveedor</button></div>
<div class="pg-eyebrow">Pedidos <span style="color:#9BA4B0">/</span> <span class="solo-pro">Soy proveedor</span><span class="solo-cli">Soy cliente</span></div>
<div class="hdr"><div class="pg-title" style="margin:0">Pedido PO-77-118</div><span class="badge info">En curso</span><span class="scope cir"><i class="ti ti-circles"></i>Norte</span><span class="badge neu">Pedido directo</span></div>
<div class="pg-sub"><span class="solo-pro">Cliente: Rodamientos García SA</span><span class="solo-cli">Proveedor: Rodamientos del Sur SL</span> · creado el 1-dic-2026 a las 09:14</div>

<div class="notice dng solo-pro"><i class="ti ti-alert-triangle"></i><div><b>El precio no coincide con tu inventario.</b> El precio de este pedido no es el que guardaba la copia de tu fila de precio en «Norte». Revísalo antes de servirlo; puedes cancelarlo.</div></div>
<div class="notice solo-pro"><i class="ti ti-info-circle"></i><div>La frescura del precio no se pudo comprobar en este dispositivo.</div></div>

<div class="ped-grid">
<div>
  <div class="card"><div class="card-t">Pedido</div>
    <div class="kv">
      <div class="k">Referencia</div><div class="v"><span class="ref-code">NU 2210 ECP</span> <span class="badge brand">SKF</span></div>
      <div class="k">Cantidad</div><div class="v">2</div>
      <div class="k">Precio unitario</div><div class="v big">148,20 EUR <i class="ti ti-lock lock"></i></div>
      <div class="k">Importe</div><div class="v">296,40 EUR</div>
      <div class="k">Transporte</div><div class="v muted">—</div>
      <div class="k">Plazo</div><div class="v muted">—</div>
      <div class="k">Nota</div><div class="v">Entrega en almacén de Valencia.</div>
    </div>
  </div>
  <div class="card"><div class="card-t">Números</div>
    <div class="numrow"><div class="k">Nº de pedido</div><input class="inp solo-cli" maxlength="64" placeholder="PO-2026-0412"><span class="v mono solo-pro">PO-77-118</span><button class="btn-sec solo-cli">Guardar</button></div>
    <div class="numrow"><div class="k">Envío número</div><input class="inp solo-pro" maxlength="64" placeholder="ALB-88231"><span class="v muted solo-cli">Sin poner</span><button class="btn-sec solo-pro">Guardar</button></div>
    <div class="hint">Cada parte pone y cambia solo su número. Los números van en claro.</div>
  </div>
  <div class="card"><div class="card-t">Acciones</div>
    <div class="acts">
      <button class="btn-pri solo-pro" disabled title="Pon antes el Envío número">Marcar entregado</button>
      <button class="btn-dng" onclick="openM('mCancelar')">Cancelar pedido</button>
    </div>
    <div class="hint solo-pro" style="margin-top:8px">Para marcarlo entregado hace falta el Envío número.</div>
  </div>
</div>
<div>
  <div class="card"><div class="card-t">Adjuntos</div>
    <div class="att-row"><i class="ti ti-file-type-pdf" style="color:#DC2626;font-size:18px"></i><div class="n">orden-compra-77-118.pdf<div class="m">Orden de compra · Rodamientos García SA · 1-dic 09:20</div></div><button class="btn-sec" style="padding:4px 9px;font-size:12px"><i class="ti ti-download"></i></button></div>
    <div style="margin-top:12px"><button class="btn-sec solo-pro"><i class="ti ti-paperclip"></i>Adjuntar albarán o factura</button><button class="btn-sec solo-cli"><i class="ti ti-paperclip"></i>Adjuntar orden de compra</button></div>
    <div class="hint" style="margin-top:8px">PDF, PNG o JPG, hasta 10 MB. Se cifra en tu navegador. Un adjunto no se borra: para corregirlo, sube otro.</div>
  </div>
  <div class="card"><div class="card-t">Historial</div>
    <div class="ev"><span class="t">1-dic 09:20</span><span class="d">Ana Ruiz (Rodamientos García SA) adjuntó una orden de compra</span></div>
    <div class="ev"><span class="t">1-dic 09:15</span><span class="d">Ana Ruiz (Rodamientos García SA) puso el Nº de pedido PO-77-118</span></div>
    <div class="ev"><span class="t">1-dic 09:14</span><span class="d">Ana Ruiz (Rodamientos García SA) creó el pedido directo en «Norte»</span></div>
  </div>
</div>
</div>

<div class="sec-title">Otros estados de la ficha</div>
<div class="tbl-card"><table><thead><tr><th>Estado</th><th>Cliente ve</th><th>Proveedor ve</th></tr></thead><tbody>
<tr><td><span class="badge info">En curso</span></td><td>Su Nº de pedido, adjuntar orden de compra, Cancelar pedido</td><td>Su Envío número, adjuntar albarán o factura, Marcar entregado, Cancelar pedido</td></tr>
<tr><td><span class="badge ok">Entregado</span></td><td>Solo lectura</td><td>Registrar devolución</td></tr>
<tr><td><span class="badge neu">Cancelado</span> <span class="badge warn">Devuelto</span></td><td>Solo lectura</td><td>Solo lectura</td></tr>
</tbody></table></div>
<div style="margin-top:12px"><button class="btn-sec" onclick="openM('mDevolver')">Ver el diálogo de devolución</button></div>

<div class="modal-overlay" id="mCancelar"><div class="modal">
  <div class="modal-title">Cancelar pedido</div>
  <div class="modal-body">El pedido pasará a Cancelado sin que la otra empresa tenga que confirmarlo. No se puede deshacer. Quedará en el historial con tu nombre.</div>
  <div class="modal-actions"><button class="btn-sec" onclick="closeM('mCancelar')">Volver</button><button class="btn-dng">Cancelar pedido</button></div>
</div></div>

<div class="modal-overlay" id="mDevolver"><div class="modal">
  <div class="modal-title">Registrar devolución</div>
  <div class="modal-body">Cuando hayas recibido la mercancía devuelta. La devolución es del pedido entero.</div>
  <div class="field"><label class="lbl">Número de devolución</label><input class="inp" maxlength="64" placeholder="DEV-2026-031"></div>
  <div class="field"><label class="lbl">Albarán de devolución o factura rectificativa</label><button class="btn-sec"><i class="ti ti-paperclip"></i>Elegir fichero</button><div class="hint" style="margin-top:6px">Obligatorio. PDF, PNG o JPG, hasta 10 MB.</div></div>
  <div class="modal-actions"><button class="btn-sec" onclick="closeM('mDevolver')">Volver</button><button class="btn-pri" disabled>Registrar devolución</button></div>
</div></div>
"""

PED2_JS = """
function lado(l,b){document.body.classList.toggle('cli',l==='cli');b.parentElement.querySelectorAll('button').forEach(x=>x.classList.toggle('act',x===b))}
"""


def ped2():
    return pagina("PED-02", "Ficha del pedido", "Pedidos", PED2_HTML, PED2_CSS, PED2_JS, badges=AVISO, vera_sub="Agente de pedidos")


PANTALLAS["PED-02 · Ficha del pedido v1.0.html"] = ped2

# ---------------------------------------------------------------------------------------------------------
PED3_CSS = """
.stock-warn{display:none;color:#B45309;font-size:12px;margin-top:6px}
.stock-warn.on{display:block}
"""

PED3_HTML = """
{aviso}
<div class="fantasma">Formulario, filtros y lista previa de SRCH-01 aprobada · sin cambios</div>
<div class="tbl-card"><table>
<thead><tr><th>Empresa</th><th>Referencia + Marca</th><th class="num">Stock</th><th>Precio de socio <span class="nuevo-tag">Nuevo</span></th><th>Pedir y Consultar <span class="nuevo-tag">Nuevo</span></th></tr></thead>
<tbody>
<tr><td>Rodamientos García SA</td><td><span class="ref-code">NU 2210 ECP</span> <span class="badge brand">SKF</span> <span class="badge neu">Solo socios</span></td><td class="num">8</td>
<td><div class="mono"><span class="scope cir"><i class="ti ti-circles"></i>Norte</span> 148,20 EUR <i class="ti ti-lock lock"></i></div><div class="mono" style="margin-top:4px"><span class="scope cir"><i class="ti ti-circles"></i>Centro</span> 151,00 EUR <i class="ti ti-lock lock"></i></div></td>
<td><button class="btn-pri" onclick="openM('mPedir')">Pedir</button> <button class="btn-sec" onclick="openM('mConsultar')">Consultar</button></td></tr>
<tr><td>Rodamientos García SA</td><td><span class="ref-code">NU 2210 E</span> <span class="badge brand">NSK</span></td><td class="num">20</td>
<td><span class="scope cir"><i class="ti ti-circles"></i>Norte</span> <span class="badge warn">Precio pendiente de actualizar</span></td>
<td><button class="btn-sec">Consultar</button></td></tr>
<tr><td>Suministros Levante SL</td><td><span class="ref-code">NU 2210 ECP</span> <span class="badge brand">FAG</span></td><td class="num">3</td>
<td><span class="scope cir"><i class="ti ti-circles"></i>Norte</span> <span class="muted" style="font-size:12px">Sin precio en este círculo</span></td>
<td><button class="btn-sec">Consultar</button></td></tr>
<tr><td>Transmisiones Ibéricas SA</td><td><span class="ref-code">NU 2210 E</span> <span class="badge brand">NSK</span></td><td class="num">14</td>
<td><span class="muted" style="font-size:12px">—</span></td>
<td><button class="btn-sec">Consultar</button></td></tr>
</tbody></table></div>

<div class="modal-overlay open" id="mPedir"><div class="modal">
  <div class="modal-title">Pedir NU 2210 ECP · SKF a Rodamientos García SA</div>
  <div class="modal-body">Pedido directo al precio que la empresa cargó para el círculo, sin consulta ni oferta. El pedido guarda ese precio aunque después cambie.</div>
  <label class="lbl">Círculo</label>
  <div class="radio-opt checked" onclick="circ(this)"><i class="ti ti-circles" style="color:#B8924A"></i>Norte<span class="rprice">148,20 EUR</span></div>
  <div class="radio-opt" onclick="circ(this)"><i class="ti ti-circles" style="color:#B8924A"></i>Centro<span class="rprice">151,00 EUR</span></div>
  <div class="field" style="margin-top:8px"><label class="lbl">Cantidad</label><input class="inp" type="number" min="1" placeholder="2" oninput="document.getElementById('sw').classList.toggle('on',this.value>8)">
    <div class="stock-warn" id="sw"><i class="ti ti-alert-triangle"></i> Supera el stock declarado (8). Puedes pedir igualmente; el proveedor puede cancelar.</div></div>
  <div class="field"><label class="lbl">Tu Nº de pedido <span class="muted">(opcional)</span></label><input class="inp" maxlength="64" placeholder="PO-2026-0412"></div>
  <div class="field"><label class="lbl">Nota para el proveedor <span class="muted">(opcional)</span></label><input class="inp" maxlength="500" placeholder="Entrega en almacén de Valencia"></div>
  <div class="hint">Precio y nota se cifran en tu navegador.</div>
  <div class="modal-actions"><button class="btn-sec" onclick="closeM('mPedir')">Cancelar</button><button class="btn-pri">Hacer pedido</button></div>
</div></div>

<div class="modal-overlay" id="mConsultar"><div class="modal">
  <div class="modal-title">¿En qué círculo consultas?</div>
  <div class="modal-body">Esta línea es solo para socios: la consulta va al hilo del círculo que elijas con Rodamientos García SA.</div>
  <div class="radio-opt checked" onclick="circ(this)"><i class="ti ti-circles" style="color:#B8924A"></i>Norte</div>
  <div class="radio-opt" onclick="circ(this)"><i class="ti ti-circles" style="color:#B8924A"></i>Centro</div>
  <div class="modal-actions"><button class="btn-sec" onclick="closeM('mConsultar')">Cancelar</button><button class="btn-pri">Consultar</button></div>
</div></div>
""".replace("{aviso}", aviso_complemento(
    "SRCH-01 · SRCH v1.0.html",
    "en la lista de ofertas, la columna «Precio de socio» (el precio de cada círculo que compartes con esa empresa, "
    "o «Sin precio en este círculo» o «Precio pendiente de actualizar»), el botón «Pedir» solo donde hay precio "
    "vigente, el diálogo «Pedir» (abierto en esta maqueta) y, para una línea «solo socios», la elección de círculo "
    "al consultar. La tabla de fondo es un extracto: sus columnas de siempre siguen como en SRCH-01"))

PED3_JS = """
function circ(o){o.parentElement.querySelectorAll('.radio-opt').forEach(x=>x.classList.toggle('checked',x===o))}
"""


def ped3():
    return pagina("SRCH-01-C", "Complemento de búsqueda: Pedir", "Comprando", PED3_HTML, PED3_CSS, PED3_JS, badges=AVISO)


PANTALLAS["SRCH-01-C · Complemento de busqueda Pedir v1.0.html"] = ped3

# ---------------------------------------------------------------------------------------------------------
PANEL_CSS = """
.dash-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px;max-width:900px}
.dash-card{background:white;border:1px solid #E5E7EB;border-radius:10px;padding:18px 20px;cursor:pointer;display:flex;flex-direction:column;gap:10px}
.dash-card:hover{box-shadow:0 4px 14px rgba(27,37,55,.08);border-color:#D1D5DB}
.dash-card-wide{grid-column:1 / -1}
.dash-card-hd{display:flex;align-items:center;gap:9px}
.dash-ico{width:32px;height:32px;border-radius:7px;background:rgba(37,99,235,.08);color:#2563EB;display:flex;align-items:center;justify-content:center;font-size:17px}
.dash-title{font-family:'Montserrat',sans-serif;font-size:13px;font-weight:700;color:#1B2537;text-transform:uppercase;letter-spacing:.04em}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:20px}
.col-t{font-size:12px;color:#6B7A99;font-weight:500;margin-bottom:8px}
.cnts{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.cnt-n{font-family:'Montserrat',sans-serif;font-size:24px;font-weight:700;color:#1B2537;line-height:1}
.cnt-l{font-size:11px;color:#6B7A99;margin-top:3px}
.mes{margin-top:12px;padding-top:12px;border-top:1px solid #F3F4F6;font-size:13px;color:#374151}
.mes b{font-family:'IBM Plex Mono',monospace;color:#1B2537}
"""


def bloque(titulo, c, mes):
    return (f'<div><div class="col-t">{titulo}</div><div class="cnts">'
            + "".join(f'<div><div class="cnt-n">{n}</div><div class="cnt-l">{l}</div></div>'
                      for n, l in zip(c, ["En curso", "Entregados", "Cancelados", "Devueltos"]))
            + f'</div><div class="mes">{mes}</div></div>')


PANEL_HTML = f"""
{{aviso}}
<div class="fantasma">Cabecera y bloques de PANEL-01 aprobada · sin cambios</div>
<div class="dash-grid">
  <div class="dash-card dash-card-wide">
    <div class="dash-card-hd"><div class="dash-ico"><i class="ti ti-receipt"></i></div><div class="dash-title">Pedidos <span class="nuevo-tag">Nuevo</span></div><span class="navcount" style="margin-left:auto">2 nuevos</span></div>
    <div class="cols">
      {bloque("Compras", (1, 1, 1, 0), "Compras de diciembre: <b>194,00 EUR</b>")}
      {bloque("Ventas", (1, 0, 0, 1), "Ventas de diciembre: <b>296,40 EUR</b>")}
    </div>
    <div class="hint">Recuentos del servidor. Importes sumados en tu navegador, por divisa y sin convertir.</div>
  </div>
</div>
""".replace("{aviso}", aviso_complemento(
    "PANEL-01 · PANEL v1.0.html",
    "un bloque «Pedidos» con los recuentos de compras y ventas por estado y lo comprado y vendido en el mes, por "
    "divisa. Va el primero, a todo el ancho"))


def panel():
    return pagina("PANEL-01-C", "Complemento del Panel", "Panel", PANEL_HTML, PANEL_CSS, badges=AVISO)


PANTALLAS["PANEL-01-C · Complemento del Panel v1.0.html"] = panel
