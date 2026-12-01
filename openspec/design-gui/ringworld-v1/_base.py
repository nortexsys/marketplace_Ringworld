"""Shell, CSS y JS comunes de los HTML de diseño de Ringworld v1 (tareas 0.6 de add-trade-circles y add-purchase-orders).

Cada HTML es autocontenido: el Coder del arnés solo lee el fichero de `approved_html`, así que el shell, el CSS
y el JS van dentro de cada uno. El shell se copia del aprobado (`Rinworld_app_shell.html`) con el menú de v1.
Lo usa `_generar.py`.
"""
import pathlib

AQUI = pathlib.Path(__file__).parent

NAV = [("Panel", "ti-layout-dashboard"), ("Vendiendo", "ti-tag"), ("Comprando", "ti-shopping-cart"),
       ("Hilos", "ti-messages"), ("Pedidos", "ti-receipt"), ("Inventario", "ti-package"),
       ("Socios", "ti-circles"), ("Empresas", "ti-building"), ("Foros", "ti-notes"), ("Contacto", "ti-headset")]

SHELL_CSS = """
*{margin:0;padding:0;box-sizing:border-box}
html,body{height:100vh;font-family:'Inter',sans-serif}
.bwshell{position:fixed;inset:0;display:flex;flex-direction:column;overflow:hidden}
.bwbrand{height:24px;background:#07111F;display:flex;align-items:center;justify-content:space-between;padding:0 20px;font-size:10px;font-weight:400;letter-spacing:.08em;text-transform:uppercase;color:rgba(255,255,255,.45);flex-shrink:0}
.bwnav{height:72px;background:#07111F;display:flex;align-items:center;padding:0 14px;flex-shrink:0;z-index:100}
.bwhbg{width:30px;height:30px;background:none;border:none;cursor:pointer;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:4px;border-radius:4px;padding:6px;flex-shrink:0;transition:background .12s}
.bwhbg:hover{background:rgba(255,255,255,.08)}
.bwhbg span{display:block;width:14px;height:1.5px;background:white}
.bwnavdiv{width:1px;height:18px;background:rgba(255,255,255,.15);margin:0 8px;flex-shrink:0}
.bwnavitems{display:flex;align-items:center;flex:1;overflow:hidden}
.bwnavitem{padding:0 12px;height:72px;display:flex;align-items:center;gap:6px;font-size:12px;font-weight:500;color:rgba(255,255,255,.55);cursor:pointer;border-bottom:2px solid transparent;white-space:nowrap;transition:all .12s;flex-shrink:0}
.bwnavitem:hover{color:rgba(255,255,255,.9)}
.bwnavitem.act{color:white;border-bottom-color:#2563EB}
.navcount{background:#2563EB;color:white;font-size:9px;font-weight:600;border-radius:8px;padding:1px 5px;min-width:16px;text-align:center}
.bwnavright{display:flex;align-items:center;gap:12px;flex-shrink:0;margin-left:auto}
.bwnavuser{text-align:right}
.bwnavco{font-size:11px;font-weight:500;color:white;white-space:nowrap}
.bwnavun{font-size:11px;color:rgba(255,255,255,.45);white-space:nowrap}
.bwnavsout{padding:5px 12px;border-radius:4px;background:rgba(255,255,255,.07);border:.5px solid rgba(255,255,255,.14);color:rgba(255,255,255,.65);font-size:11px;font-weight:500;cursor:pointer;white-space:nowrap;font-family:inherit}
.bwmain{display:flex;flex:1;overflow:hidden;position:relative}
.bwsbo{position:absolute;inset:0;background:rgba(0,0,0,0);z-index:20;pointer-events:none;transition:background .2s}
.bwsbo.open{background:rgba(0,0,0,.38);pointer-events:auto}
.bwsb{position:absolute;left:0;top:0;bottom:0;width:210px;background:#1B2537;z-index:21;display:flex;flex-direction:column;transform:translateX(-100%);transition:transform .2s ease}
.bwsb.open{transform:translateX(0)}
.bwsbh{padding:12px 14px;border-bottom:.5px solid rgba(255,255,255,.08);display:flex;justify-content:flex-end}
.bwsbx{width:24px;height:24px;background:none;border:none;color:rgba(255,255,255,.5);cursor:pointer;font-size:18px;border-radius:4px;font-family:inherit}
.bwsbnav{flex:1;padding:8px 0;overflow-y:auto}
.bwsbitem{display:flex;align-items:center;gap:10px;padding:10px 14px;font-size:12px;font-weight:500;color:rgba(255,255,255,.5);cursor:pointer;border-left:2px solid transparent}
.bwsbitem i{font-size:16px}
.bwsbitem:hover{color:rgba(255,255,255,.85);background:rgba(255,255,255,.05)}
.bwsbitem.act{color:white;border-left-color:#2563EB;background:rgba(37,99,235,.12)}
.bwcnt{flex:1;overflow-y:auto;padding:24px 28px 40px;background:#F1F3F6;min-width:0}
.bwvera{width:calc(33.333% - .5px);min-width:32px;background:#FAF8F4;display:flex;flex-direction:column;overflow:hidden;transition:width .2s ease;position:relative;flex-shrink:0;border-left:.5px solid rgba(184,146,74,.18)}
.bwvera.col{width:32px}
.bwveratg{position:absolute;left:-11px;top:50%;transform:translateY(-50%);width:22px;height:36px;background:#FAF8F4;border:.5px solid rgba(184,146,74,.22);border-radius:5px 0 0 5px;cursor:pointer;display:flex;align-items:center;justify-content:center;color:#6B7A99;font-size:13px;z-index:2}
.bwvera-resize{position:absolute;left:0;top:0;bottom:0;width:5px;cursor:col-resize;z-index:1}
.bwveralbl{display:none;writing-mode:vertical-rl;transform:rotate(180deg);font-family:'Montserrat',sans-serif;font-weight:700;font-size:12px;color:#6B7A99;letter-spacing:.05em;align-items:center;justify-content:center;flex:1;cursor:pointer}
.bwvera.col .bwveralbl{display:flex}
.bwvera.col .bwvh,.bwvera.col .bwchat,.bwvera.col .bwia{display:none}
.bwvh{padding:12px;border-bottom:.5px solid rgba(184,146,74,.18);display:flex;align-items:center;gap:9px;flex-shrink:0}
.bwvico{width:28px;height:28px;border-radius:50%;background:#1B2537;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.bwvname{font-family:'Montserrat',sans-serif;font-weight:700;font-size:15px;color:#1B2537;letter-spacing:.02em}
.bwvsub{font-size:13px;color:#6B7A99}
.bwvdot{margin-left:auto;width:7px;height:7px;border-radius:50%;background:#16a34a;flex-shrink:0}
.bwchat{flex:1;overflow-y:auto;padding:12px 10px;display:flex;flex-direction:column;gap:10px}
.bwmsg{display:flex;flex-direction:column;gap:3px}
.bwmsg.u{align-items:flex-end}.bwmsg.v{align-items:flex-start}
.bwbub{padding:9px 11px;border-radius:10px;font-size:14px;line-height:1.5;max-width:92%}
.bwmsg.u .bwbub{background:#1B2537;color:#dde2ea;border-bottom-right-radius:3px}
.bwmsg.v .bwbub{background:white;color:#1B2537;border-bottom-left-radius:3px;border-left:2px solid #B8924A}
.bwts{font-size:12px;color:#6B7A99;padding:0 3px}
.bwia{padding:10px;border-top:.5px solid rgba(184,146,74,.18);flex-shrink:0}
.bwir{display:flex;gap:6px;align-items:flex-end}
.bwinpa{flex:1;padding:8px 10px;border-radius:7px;border:.5px solid rgba(184,146,74,.3);background:white;font-family:inherit;font-size:14px;color:#1B2537;resize:none;outline:none;min-height:34px;max-height:72px}
.bwinpa:focus{border-color:#2563EB}
.bwinpa::placeholder{color:#9BA4B0}
.bwsnd{width:32px;height:32px;border-radius:7px;background:#2563EB;border:none;cursor:pointer;color:white;font-size:14px;flex-shrink:0}
::-webkit-scrollbar{width:3px}::-webkit-scrollbar-thumb{background:rgba(107,122,153,.2);border-radius:3px}
"""

COMMON_CSS = """
.pg-eyebrow{font-family:'Montserrat',sans-serif;font-weight:600;font-size:11px;text-transform:uppercase;letter-spacing:1.5px;color:#B8924A;margin-bottom:8px}
.pg-title{font-family:'Montserrat',sans-serif;font-weight:700;font-size:24px;color:#1B2537;letter-spacing:.3px;line-height:1.2;margin-bottom:4px}
.pg-sub{font-size:14px;color:#6B7A99;line-height:1.5;margin-bottom:22px;max-width:640px}
.sec-title{font-family:'Montserrat',sans-serif;font-weight:700;font-size:13px;text-transform:uppercase;letter-spacing:.07em;color:#6B7A99;margin:24px 0 10px}
.stats-row{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:22px}
.stat-card{background:#fff;border:1px solid #E5E7EB;border-radius:6px;padding:16px 18px}
.stat-card-lbl{font-size:11px;text-transform:uppercase;letter-spacing:.07em;color:#6B7A99;font-family:'Montserrat',sans-serif;font-weight:600;margin-bottom:6px}
.stat-card-val{font-family:'IBM Plex Mono',monospace;font-size:26px;font-weight:700;color:#1B2537;line-height:1}
.stat-card-sub{font-size:11px;color:#9BA4B0;margin-top:4px}
.e2ee-bar{display:flex;align-items:center;gap:8px;font-family:'IBM Plex Mono',monospace;font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:#16a34a;margin-bottom:14px;padding:6px 10px;background:rgba(22,163,74,.06);border:1px solid rgba(22,163,74,.15);border-radius:5px;width:fit-content}
.table-toolbar{display:flex;align-items:center;gap:10px;margin-bottom:14px;flex-wrap:wrap}
.chips{display:flex;gap:6px;flex-wrap:wrap}
.chip{font-size:12px;font-weight:500;padding:5px 12px;border-radius:20px;border:1px solid #D1D5DB;background:#fff;color:#6B7A99;cursor:pointer;white-space:nowrap;transition:all .12s;font-family:inherit}
.chip:hover{border-color:#9BA4B0;color:#374151}
.chip.act{background:rgba(37,99,235,.08);border-color:rgba(37,99,235,.3);color:#1D4ED8}
.tbar-right{margin-left:auto;display:flex;gap:8px;align-items:center}
.srch{position:relative;width:280px}
.srch input{width:100%;padding:7px 52px 7px 10px;border:1px solid #D1D5DB;border-radius:3px;font-family:'Inter',sans-serif;font-size:13px;color:#1B2537;background:#fff;outline:none}
.srch input:focus{border-color:#2563EB;box-shadow:0 0 0 3px rgba(37,99,235,.08)}
.srch input::placeholder{color:#9BA4B0}
.srch .lupa{position:absolute;right:9px;top:50%;transform:translateY(-50%);color:#6B7A99;font-size:15px;cursor:pointer}
.srch .borrar{position:absolute;right:30px;top:50%;transform:translateY(-50%);color:#9BA4B0;font-size:14px;cursor:pointer;display:none}
.srch.con-texto .borrar{display:block}
.btn-pri{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;background:#2563EB;color:#fff;border:none;border-radius:3px;font-family:'Inter',sans-serif;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap}
.btn-pri:hover{opacity:.9}
.btn-pri:disabled{background:rgba(37,99,235,.32);cursor:not-allowed}
.btn-sec{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;background:#fff;border:1px solid #D1D5DB;border-radius:3px;color:#374151;font-family:'Inter',sans-serif;font-size:13px;font-weight:500;cursor:pointer;white-space:nowrap}
.btn-sec:hover{border-color:#9BA4B0;color:#1B2537}
.btn-dng{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;background:#fff;border:1px solid rgba(220,38,38,.25);border-radius:3px;color:#DC2626;font-family:'Inter',sans-serif;font-size:13px;font-weight:500;cursor:pointer;white-space:nowrap}
.btn-dng:hover{background:#FEF2F2}
.tbl-card{background:#fff;border:1px solid #E5E7EB;border-radius:6px;overflow:hidden}
table{width:100%;border-collapse:collapse;font-size:13px}
th{background:#F8F9FB;padding:9px 14px;text-align:left;font-family:'Montserrat',sans-serif;font-weight:600;font-size:11px;text-transform:uppercase;letter-spacing:.07em;color:#6B7A99;border-bottom:1px solid #E5E7EB;white-space:nowrap}
th.sort{cursor:pointer}th.sort:hover{color:#374151}
td{padding:11px 14px;border-bottom:1px solid #F3F4F6;color:#374151;vertical-align:middle}
td.num,th.num{text-align:right;font-family:'IBM Plex Mono',monospace}
tr:last-child td{border-bottom:none}
tbody tr:hover td{background:rgba(37,99,235,.025)}
tr.clic{cursor:pointer}
.ref-code{font-family:'IBM Plex Mono',monospace;font-size:12px;color:#1B2537;font-weight:500}
.mono{font-family:'IBM Plex Mono',monospace;font-size:12px}
.muted{color:#9BA4B0}
.badge{font-family:'IBM Plex Mono',monospace;font-size:10px;text-transform:uppercase;letter-spacing:.05em;padding:2px 7px;border-radius:2px;white-space:nowrap;display:inline-block}
.badge.brand{background:#1B2537;color:rgba(255,255,255,.8)}
.badge.ok{background:rgba(22,163,74,.08);color:#15803D;border:1px solid rgba(22,163,74,.2)}
.badge.neu{background:rgba(107,122,153,.08);color:#4B5563;border:1px solid rgba(107,122,153,.2)}
.badge.warn{background:rgba(217,119,6,.1);color:#B45309;border:1px solid rgba(217,119,6,.22)}
.badge.info{background:rgba(37,99,235,.08);color:#2563EB;border:1px solid rgba(37,99,235,.2)}
.badge.dng{background:rgba(220,38,38,.06);color:#DC2626;border:1px solid rgba(220,38,38,.2)}
.scope{font-family:'IBM Plex Mono',monospace;font-size:10px;padding:2px 7px;border-radius:2px;white-space:nowrap;display:inline-flex;align-items:center;gap:4px}
.scope.mkt{background:#F1F3F6;color:#6B7A99;border:1px solid #E5E7EB}
.scope.cir{background:rgba(184,146,74,.08);color:#8A6A2E;border:1px solid rgba(184,146,74,.28)}
.notice{border-left:3px solid #B8924A;background:rgba(184,146,74,.08);padding:10px 14px;font-size:13px;color:#374151;border-radius:0 4px 4px 0;margin-bottom:14px;display:flex;gap:10px;align-items:flex-start}
.notice i{color:#B8924A;font-size:16px;margin-top:1px}
.notice.dng{border-left-color:#DC2626;background:#FEF2F2}
.notice.dng i{color:#DC2626}
.tabs{display:flex;gap:0;border-bottom:1px solid #E5E7EB;margin-bottom:14px}
.tab{padding:9px 16px;font-size:13px;font-weight:500;color:#6B7A99;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px;display:flex;align-items:center;gap:6px;background:none;border-top:none;border-left:none;border-right:none;font-family:inherit}
.tab:hover{color:#374151}
.tab.act{color:#1B2537;border-bottom-color:#2563EB}
.tab .cnt{font-family:'IBM Plex Mono',monospace;font-size:10px;color:#9BA4B0}
.hint{font-family:'IBM Plex Mono',monospace;font-size:10px;text-transform:uppercase;letter-spacing:.04em;color:#6B7A99}
.lbl{display:block;font-size:12px;font-weight:500;letter-spacing:.01em;color:#1B2537;margin-bottom:6px}
.inp,select.inp{width:100%;padding:10px 12px;border:1px solid #D1D5DB;border-radius:3px;font-family:'Inter',sans-serif;font-size:13px;color:#1B2537;background:#fff;outline:none}
.inp:focus{border-color:#2563EB;box-shadow:0 0 0 3px rgba(37,99,235,.08)}
.inp::placeholder{color:#9BA4B0}
.field{margin-bottom:14px}
.radio-opt{border:1px solid #D1D5DB;border-radius:3px;padding:12px 14px;display:flex;align-items:center;gap:10px;cursor:pointer;margin-bottom:8px;font-size:13px;color:#374151}
.radio-opt.checked{border-color:#2563EB;background:rgba(37,99,235,.08)}
.radio-opt .rprice{margin-left:auto;font-family:'IBM Plex Mono',monospace;font-weight:600;color:#1B2537}
.modal-overlay{display:none;position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:200;align-items:center;justify-content:center}
.modal-overlay.open{display:flex}
.modal{background:white;border-radius:10px;padding:26px 28px;max-width:480px;width:92%;box-shadow:0 20px 60px rgba(0,0,0,.2)}
.modal-title{font-family:'Montserrat',sans-serif;font-weight:700;font-size:16px;color:#1B2537;margin-bottom:8px}
.modal-body{font-size:14px;color:#6B7A99;line-height:1.6;margin-bottom:18px}
.modal-actions{display:flex;gap:10px;justify-content:flex-end;margin-top:8px}
.mock{border:1px dashed #9BA4B0;border-radius:4px;padding:6px 10px;font-family:'IBM Plex Mono',monospace;font-size:10px;color:#6B7A99;text-transform:uppercase;letter-spacing:.05em;display:inline-flex;gap:8px;align-items:center;margin-bottom:14px}
.mock button{font-family:inherit;font-size:10px;padding:2px 8px;border:1px solid #D1D5DB;background:#fff;border-radius:2px;cursor:pointer;color:#374151}
.mock button.act{background:#1B2537;color:#fff;border-color:#1B2537}
.toggle{position:relative;width:32px;height:18px;border-radius:9px;background:#D1D5DB;cursor:pointer;display:inline-block;vertical-align:middle;transition:background .12s;border:none}
.toggle::after{content:'';position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff;transition:left .12s}
.toggle.on{background:#2563EB}
.toggle.on::after{left:16px}
.lock{color:#16a34a;font-size:12px}
"""

VERA_SVG = """<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="10" stroke="#B8924A" stroke-width="1.5"/><circle cx="12" cy="12" r="5.5" stroke="rgba(255,255,255,0.3)" stroke-width="1"/><circle cx="12" cy="12" r="2.5" stroke="#B8924A" stroke-width="1.5"/><circle cx="12" cy="6" r="1.3" fill="rgba(255,255,255,0.5)"/><circle cx="12" cy="18" r="1.3" fill="rgba(255,255,255,0.5)"/><circle cx="6" cy="12" r="1.3" fill="rgba(255,255,255,0.5)"/><circle cx="18" cy="12" r="1.3" fill="rgba(255,255,255,0.5)"/></svg>"""

SHELL_JS = """
function toggleSb(){document.getElementById('sb').classList.toggle('open');document.getElementById('sbo').classList.toggle('open')}
let vc=false;
function tgVera(){vc=!vc;document.getElementById('vera').classList.toggle('col',vc);document.getElementById('vtgi').className=vc?'ti ti-chevron-left':'ti ti-chevron-right'}
let isResizing=false;const veraPanel=document.getElementById('vera');
document.getElementById('veraResize').addEventListener('mousedown',e=>{isResizing=true;vc=false;veraPanel.classList.remove('col');e.preventDefault()});
document.addEventListener('mousemove',e=>{if(!isResizing)return;const w=document.querySelector('.bwmain').clientWidth;const n=w-e.clientX;if(n>=32&&n<=w*0.5)veraPanel.style.width=n+'px'});
document.addEventListener('mouseup',()=>{isResizing=false});
function vkey(e){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault()}}
function openM(id){document.getElementById(id).classList.add('open')}
function closeM(id){document.getElementById(id).classList.remove('open')}
document.querySelectorAll('.srch input').forEach(i=>i.addEventListener('input',()=>i.parentElement.classList.toggle('con-texto',i.value.length>0)));
document.querySelectorAll('.srch .borrar').forEach(b=>b.addEventListener('click',()=>{const i=b.parentElement.querySelector('input');i.value='';b.parentElement.classList.remove('con-texto')}));
function tabs(grp,btn){document.querySelectorAll('[data-grp="'+grp+'"]').forEach(t=>t.classList.toggle('act',t===btn));document.querySelectorAll('[data-pane="'+grp+'"]').forEach(p=>p.style.display=p.dataset.key===btn.dataset.key?'':'none')}
function chip(btn){btn.parentElement.querySelectorAll('.chip').forEach(c=>c.classList.toggle('act',c===btn))}
"""


COMPLEMENTO_CSS = """
.complemento{border:2px dashed #B8924A;background:#FAF8F4;border-radius:6px;padding:12px 16px;margin-bottom:18px;font-size:13px;color:#374151;line-height:1.55}
.complemento b{color:#1B2537}
.complemento .ct{font-family:'IBM Plex Mono',monospace;font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:#8A6A2E;margin-bottom:4px}
.nuevo-tag{font-family:'IBM Plex Mono',monospace;font-size:9px;text-transform:uppercase;letter-spacing:.06em;padding:1px 6px;border-radius:2px;background:#B8924A;color:#fff;margin-left:6px;vertical-align:middle}
.fantasma{border:1px dashed #D1D5DB;border-radius:6px;padding:14px;color:#9BA4B0;font-size:12px;text-align:center;margin:10px 0;font-family:'IBM Plex Mono',monospace;text-transform:uppercase;letter-spacing:.05em}
"""


def aviso_complemento(base_html, que_anade):
    """Banda visible: esta pantalla no sustituye a la aprobada, solo dibuja lo que se le añade."""
    return (f'<div class="complemento"><div class="ct">Complemento · no sustituye a la pantalla aprobada</div>'
            f'Base: <b>{base_html}</b>, que sigue aprobada y no cambia. Este HTML <b>solo dibuja lo que se añade</b>: '
            f'{que_anade}. Lo que aquí no aparece se queda como en la base. Las piezas marcadas '
            f'<span class="nuevo-tag">Nuevo</span> son las añadidas.</div>')


def pagina(cod, titulo, activo, contenido, css="", js="", vera_sub="Agente de búsqueda", vera_msgs=(), badges=None):
    badges = badges or {}
    css = COMPLEMENTO_CSS + css
    items = "".join(
        f'<div class="bwnavitem{" act" if n == activo else ""}">{n}'
        + (f'<span class="navcount">{badges[n]}</span>' if n in badges else "") + "</div>" for n, _ in NAV)
    side = "".join(f'<div class="bwsbitem{" act" if n == activo else ""}"><i class="ti {i}"></i>{n}</div>' for n, i in NAV)
    msgs = "".join(f'<div class="bwmsg {k}"><div class="bwbub">{t}</div><div class="bwts">{h}</div></div>'
                   for k, t, h in vera_msgs) or \
        '<div class="bwmsg v"><div class="bwbub">Hola. Soy VERA, tu asistente. ¿En qué puedo ayudarte?</div><div class="bwts">10:31</div></div>'
    return f"""<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Bearingworld.io — {cod} · {titulo}</title>
<!-- Ringworld v1, diseño propuesto el 1-dic-2026. Generado por _generar.py: no editar a mano. -->
<link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@600;700&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet">
<link href="https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@latest/dist/tabler-icons.min.css" rel="stylesheet">
<style>{SHELL_CSS}{COMMON_CSS}{css}</style>
</head>
<body>
<div class="bwshell">
  <div class="bwbrand"><div>ZERO KNOWLEDGE ARCHITECTURE · CRYPTOGRAPHIC SECURITY</div><div>CONNECT · TRADE · SECURE</div><div>INDUSTRIAL INTELLIGENCE NETWORK</div></div>
  <div class="bwnav">
    <button class="bwhbg" onclick="toggleSb()" aria-label="Abrir menú"><span></span><span></span><span></span></button>
    <img class="bwnavlogo" src="intentologo.png" alt="Bearingworld.io" style="height:46px;width:auto">
    <div class="bwnavdiv"></div>
    <div class="bwnavitems">{items}</div>
    <div class="bwnavright"><div class="bwnavuser"><div class="bwnavco">Rodamientos del Sur SL</div><div class="bwnavun">Juan Martínez</div></div><button class="bwnavsout">Cerrar sesión</button></div>
  </div>
  <div class="bwmain">
    <div class="bwsbo" id="sbo" onclick="toggleSb()"></div>
    <aside class="bwsb" id="sb"><div class="bwsbh"><button class="bwsbx" onclick="toggleSb()" aria-label="Cerrar menú">×</button></div><nav class="bwsbnav">{side}</nav></aside>
    <main class="bwcnt">
{contenido}
    </main>
    <aside class="bwvera" id="vera">
      <div class="bwvera-resize" id="veraResize"></div>
      <button class="bwveratg" onclick="tgVera()" aria-label="Colapsar VERA"><i class="ti ti-chevron-right" id="vtgi"></i></button>
      <div class="bwveralbl" onclick="tgVera()">VERA</div>
      <div class="bwvh"><div class="bwvico">{VERA_SVG}</div><div><div class="bwvname">VERA</div><div class="bwvsub">{vera_sub}</div></div><div class="bwvdot"></div></div>
      <div class="bwchat" id="bwchat">{msgs}</div>
      <div class="bwia"><div class="bwir"><textarea class="bwinpa" placeholder="Pregunta a VERA..." rows="1" onkeydown="vkey(event)"></textarea><button class="bwsnd" aria-label="Enviar">→</button></div></div>
    </aside>
  </div>
</div>
<script>{SHELL_JS}{js}</script>
</body>
</html>
"""
