#!/usr/bin/env bash
# Levanta un Postgres desechable, aplica las migraciones y corre las dos fases de
# prueba. No toca el proyecto de Supabase remoto. Requiere Docker.
#
#   Fase 1 · esquema      (base `postgres`)   — el esquema dice "no" donde debe
#   Fase 2 · catálogo     (base `bwcatalog`)  — la siembra del día 3 y la demo
#
# Las dos fases van en bases SEPARADAS a propósito: el smoke test deja sus propias
# organizaciones y líneas de inventario, y los recuentos del catálogo no pueden
# contar con datos ajenos. Mismo contenedor, así que no cuesta nada.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
NAME="bw-schema-test"
PORT="${PGPORT_TEST:-55432}"
IMAGE="postgres:16-alpine"

cleanup() { docker rm -f -v "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup

echo "· arrancando $IMAGE en :$PORT"
docker run -d --name "$NAME" -e POSTGRES_PASSWORD=postgres \
  -p "$PORT:5432" "$IMAGE" >/dev/null

# ⚠ NO SE ESPERA CON `pg_isready`, Y NO ES CAPRICHO.
#
# La imagen oficial de Postgres arranca DOS veces: durante `initdb` el entrypoint
# levanta un servidor temporal —solo socket local, para crear la base y correr los
# scripts de init—, lo para y lo relanza de verdad. `pg_isready` dice que sí
# durante esa primera ventana, y el `psql` siguiente se encuentra el socket ya
# cerrado:
#
#   psql: error: connection to server on socket ".s.PGSQL.5432" failed:
#         No such file or directory
#
# Que es exactamente como se cayó la CI el 11-ago (F-053). El primer diagnóstico
# fue "runner lento" y era incompleto: no se esperaba poco, se esperaba **la señal
# equivocada**.
#
# Se espera por tanto con una consulta de verdad, y se exige que aguante CINCO
# comprobaciones seguidas: la ventana del reinicio dura menos que eso, así que un
# sí prematuro no sobrevive al bucle.
listo=0
estables=0
for _ in $(seq 1 90); do
  if docker exec -e PGPASSWORD=postgres "$NAME" \
       psql -U postgres -d postgres -qtAc 'select 1' >/dev/null 2>&1; then
    estables=$((estables + 1))
    if [ "$estables" -ge 5 ]; then listo=1; break; fi
  else
    estables=0
  fi
  sleep 1
done

if [ "$listo" -ne 1 ]; then
  {
    echo
    echo "!! Postgres no aceptó conexiones estables en 90s. Esto es lo que se sabe:"
    docker ps -a --filter "name=$NAME" --format '   contenedor: {{.Status}} · {{.Ports}}' || true
    echo "   pg_isready dice:"
    docker exec "$NAME" pg_isready -U postgres || true
    echo "   y una conexión de verdad dice:"
    docker exec -e PGPASSWORD=postgres "$NAME" \
      psql -U postgres -d postgres -qtAc 'select 1' 2>&1 | sed 's/^/   /' || true
    echo "   últimas 40 líneas del log del contenedor:"
    docker logs --tail 40 "$NAME" 2>&1 | sed 's/^/   /' || true
  } >&2
  exit 1
fi

# $1 = fichero · $2 = base de datos (por defecto `postgres`)
run() {
  docker exec -i -e PGPASSWORD=postgres "$NAME" \
    psql -U postgres -d "${2:-postgres}" -v ON_ERROR_STOP=1 -q -f - < "$1"
}

migrate() {
  run "$ROOT/supabase/tests/00_auth_stub.sql" "$1"
  for m in "$ROOT"/supabase/migrations/*.sql; do
    run "$m" "$1"
  done
  run "$ROOT/supabase/tests/00b_personas_del_banco.sql" "$1"
}

# -----------------------------------------------------------------------------
# Fase 1 · esquema
# -----------------------------------------------------------------------------
echo "· fase 1 · stub de auth y migraciones"
migrate postgres

echo "· fase 1 · smoke test del esquema"
run "$ROOT/supabase/tests/01_schema_smoke.sql"

echo "· fase 1 · invariantes de privilegios (F-192, 0071)"
run "$ROOT/supabase/tests/06_privilegios_asserts.sql"

# Los parciales «solo SQL» de la matriz de trazabilidad (corriente C). Fixture propia; va después de 01
# y después de `06_privilegios_asserts.sql` (F-192): crea un operador y 20 organizaciones.
echo "· fase 1 · parciales solo SQL"
run "$ROOT/supabase/tests/07_parciales_sql.sql"

echo "· fase 1 · uso y cupo de VERA (0068)"
run "$ROOT/supabase/tests/08_vera_uso.sql"

echo "· fase 1 · SIN_PRUEBA de la matriz que solo prueba la base"
run "$ROOT/supabase/tests/09_sin_prueba_sql.sql"

echo "· fase 1 · clave normalizada de la referencia (0073-0075)"
run "$ROOT/supabase/tests/10_clave_normalizada.sql"

echo "· fase 1 · búsqueda en dos fases (0076)"
run "$ROOT/supabase/tests/11_busqueda_dos_fases.sql"

echo "· fase 1 · etiqueta de referencia en los mensajes (0080)"
run "$ROOT/supabase/tests/12_etiqueta_mensaje.sql"

echo "· fase 1 · hilos sin leer (0082)"
run "$ROOT/supabase/tests/13_hilos_sin_leer.sql"

echo "· fase 1 · etiqueta con una línea publicada de la otra empresa (0083)"
run "$ROOT/supabase/tests/14_etiqueta_linea_publicada.sql"

echo "· fase 1 · círculos de comercio: formación, admisión, salida y suscripción (0084)"
run "$ROOT/supabase/tests/15_circulos.sql"
echo "· fase 1 · invitación de terceros a un círculo (0087)"
run "$ROOT/supabase/tests/15b_invitacion_de_terceros.sql"
echo "· fase 1 · hilos por círculo (0086, ADR-004)"
run "$ROOT/supabase/tests/16_hilos_por_circulo.sql"
echo "· fase 1 · clave y tarifa por círculo (0088, ADR-005)"
run "$ROOT/supabase/tests/17_precio_por_circulo.sql"
echo "· fase 1 · rendimiento de los círculos: forma del plan (0089, F-292)"
run "$ROOT/supabase/tests/18_rendimiento_circulos.sql"
echo "· fase 1 · avisos de círculo (0091, circle-notifications)"
run "$ROOT/supabase/tests/19_avisos_de_circulo.sql"
echo "· fase 1 · una empresa suspendida no vota (0092)"
run "$ROOT/supabase/tests/20_suspendida_no_vota.sql"
echo "· fase 1 · estado de escritura del hilo (0093-0094, ADR-004 D-9)"
run "$ROOT/supabase/tests/21_estado_de_escritura_del_hilo.sql"
echo "· fase 1 · filas de la tarifa propia para INV-08 (0095)"
run "$ROOT/supabase/tests/22_filas_de_la_tarifa.sql"
echo "· fase 1 · revisión de seguridad de los círculos (0096, F-301 a F-304)"
run "$ROOT/supabase/tests/23_revision_seguridad_circulos.sql"
echo "· fase 1 · el foro solo existe en el mercado (0097)"
run "$ROOT/supabase/tests/24_foro_solo_mercado.sql"
echo "· fase 1 · en qué ámbitos se consulta una línea (0098)"
run "$ROOT/supabase/tests/25_ambitos_de_consulta.sql"
echo "· fase 1 · pedidos: origen oferta, estados, números, eventos y visibilidad (0099)"
run "$ROOT/supabase/tests/26_pedidos.sql"
echo "· fase 1 · pedido directo (0100)"
run "$ROOT/supabase/tests/27_pedido_directo.sql"
echo "· fase 1 · adjuntos del pedido (0101)"
run "$ROOT/supabase/tests/28_adjuntos_pedido.sql"
echo "· fase 1 · anular adjunto (0105)"
run "$ROOT/supabase/tests/29_anular_adjunto.sql"
echo "· fase 1 · no se escribe a una empresa suspendida (0106)"
run "$ROOT/supabase/tests/30_no_escribir_a_suspendida.sql"
echo "· fase 1 · pedidos que superan el stock, para el proveedor (0107)"
run "$ROOT/supabase/tests/31_pedidos_sobre_stock.sql"
echo "· fase 1 · «Precios para socios» solo con círculos activos (0108)"
run "$ROOT/supabase/tests/32_tarifas_solo_activos.sql"
echo "· fase 1 · los pedidos que nacen de una oferta cuentan en el aviso de stock (0109, F-308)"
run "$ROOT/supabase/tests/33_pedidos_sobre_stock_de_oferta.sql"
echo "· fase 1 · cliente y proveedora del pedido tras una contraoferta (0110, F-310)"
run "$ROOT/supabase/tests/34_pedido_tras_contraoferta.sql"
echo "· fase 1 · lo que exige una persona (0111, ADR-006 D-4)"
run "$ROOT/supabase/tests/35_persona_para_aceptar.sql"
echo "· fase 1 · la API de credenciales (0112-0113, ADR-006 D-2, D-3, D-9)"
run "$ROOT/supabase/tests/36_api.sql"
echo "· fase 1 · eventos, webhooks e integraciones en la web (0114-0115)"
run "$ROOT/supabase/tests/37_webhooks_e_integraciones.sql"
echo "· fase 1 · el MCP remoto: OAuth, consentimiento, el AGENTE y el aviso de caducidad (0116, add-remote-mcp)"
run "$ROOT/supabase/tests/38_mcp_remoto.sql"
echo "· fase 1 · agentes de IA: borrar a su persona y lo que ella ve de ellos (0117, add-remote-mcp)"
run "$ROOT/supabase/tests/39_agentes_borrado_y_visibilidad.sql"
echo "· fase 1 · conectar una IA con la web abierta hace más de 10 minutos: rebind del consentimiento (0118, add-remote-mcp)"
run "$ROOT/supabase/tests/40_oauth_rebind.sql"
echo "· fase 1 · el nombre de la persona administradora, solo de empresas del directorio (0119, F-315)"
run "$ROOT/supabase/tests/41_nombre_admin_solo_directorio.sql"
echo "· fase 1 · el límite de inventario, por empresa (0120)"
run "$ROOT/supabase/tests/42_limite_por_empresa.sql"
echo "· fase 1 · lo que nadie reescribe en un hilo (0121)"
run "$ROOT/supabase/tests/43_columnas_del_hilo.sql"
echo "· fase 1 · solicitudes de acceso: límites por hora (0123)"
run "$ROOT/supabase/tests/44_solicitudes_de_acceso.sql"
echo "· fase 1 · pedir una versión nueva de la clave de un círculo (0122)"
run "$ROOT/supabase/tests/45_pedir_version_nueva_de_clave.sql"
echo "· fase 1 · límites del foro y de los adjuntos (0124, 0125)"
run "$ROOT/supabase/tests/46_foro_y_adjuntos.sql"
echo "· fase 1 · empresa activa y comprobaciones de email (0126)"
run "$ROOT/supabase/tests/47_empresa_activa_y_emails.sql"
echo "· fase 1 · peticiones de autorización acotadas (0127)"
run "$ROOT/supabase/tests/48_peticiones_oauth.sql"
echo "· fase 1 · la búsqueda calcula las empresas visibles una vez (0128, F-317)"
run "$ROOT/supabase/tests/49_busqueda_empresas_una_vez.sql"
echo "· fase 1 · generar claves nuevas pide la contraseña (0129)"
run "$ROOT/supabase/tests/50_claves_nuevas_con_contrasena.sql"
echo "· fase 1 · el alta usa los datos aprobados (0130)"
run "$ROOT/supabase/tests/51_alta_con_los_datos_aprobados.sql"

echo
echo "ESQUEMA VERDE"

# -----------------------------------------------------------------------------
# Fase 2 · catálogo de demo
# -----------------------------------------------------------------------------
echo
echo "· fase 2 · base limpia para el catálogo"
docker exec -e PGPASSWORD=postgres "$NAME" \
  psql -U postgres -d postgres -q -c 'drop database if exists bwcatalog' -c 'create database bwcatalog'
migrate bwcatalog

echo "· fase 2 · fixture y siembra"
run "$ROOT/supabase/tests/02_catalog_fixture.sql" bwcatalog
# Los dos ficheros de siembra se ejecutan TAL CUAL, sin copia intermedia: si el
# test probara una copia, probaría otra cosa que lo que se despliega.
run "$ROOT/supabase/seed/demo_orgs.sql"    bwcatalog
run "$ROOT/supabase/seed/catalog_demo.sql" bwcatalog

echo "· fase 2 · asertos del catálogo"
run "$ROOT/supabase/tests/03_catalog_asserts.sql" bwcatalog

echo "· fase 2 · segunda pasada de la siembra (idempotencia)"
run "$ROOT/supabase/seed/catalog_demo.sql"          bwcatalog
run "$ROOT/supabase/tests/04_catalog_idempotent.sql" bwcatalog

# -----------------------------------------------------------------------------
# Fase 3 · deriva de frescura y re-anclaje (día 12 · F-094)
# -----------------------------------------------------------------------------
# LA SIEMBRA RECIÉN CORRIDA SIEMPRE PASA LOS ASERTOS DE FRESCURA, Y POR ESO NO
# BASTA CON CORRERLOS.
#
# `catalog_demo.sql` usa fechas relativas a `now()`, así que dos líneas más
# arriba el catálogo es perfecto por construcción. El defecto que se llevó por
# delante la columna Antigüedad no está en la siembra: está en el CALENDARIO —
# siete días después de sembrar, 220 de 221 líneas pasaban de 7 días y ningún
# aserto se enteró.
#
# Aquí se envejece el catálogo a propósito para que el defecto exista dentro de
# la prueba, y se comprueban las dos mitades:
#
#   · envejecido y sin re-anclar, `05` tiene que FALLAR — si pasara, el aserto
#     no estaría mirando lo que dice mirar (F-047 · F-058 · F-074);
#   · re-anclado, tiene que pasar.
#
# El negativo y el positivo, en la misma corrida y sobre los mismos datos.
echo
echo "· fase 3 · se envejece el catálogo 9 días (la deriva real del 14-ago)"
docker exec -e PGPASSWORD=postgres "$NAME" psql -U postgres -d bwcatalog -q   -c "update public.inventory_lines set last_upload_at = last_upload_at - interval '9 days'" >/dev/null

echo "· fase 3 · ANCLA NEGATIVA: los asertos de frescura tienen que fallar ahora"
if run "$ROOT/supabase/tests/05_freshness_asserts.sql" bwcatalog >/dev/null 2>&1; then
  echo "!! 05_freshness_asserts.sql PASÓ con el catálogo envejecido 9 días." >&2
  echo "   Ese es justo el estado que se lleva por delante la columna Antigüedad," >&2
  echo "   así que el fichero no está comprobando lo que dice comprobar." >&2
  exit 1
fi
echo "   OK · falla como debe"

echo "· fase 3 · re-anclaje"
run "$ROOT/supabase/seed/reanchor_freshness.sql" bwcatalog

echo "· fase 3 · asertos de frescura"
run "$ROOT/supabase/tests/05_freshness_asserts.sql" bwcatalog

echo
echo "CATALOGO VERDE"
