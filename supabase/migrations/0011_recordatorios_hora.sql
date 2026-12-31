-- Recordatorios con hora (ver docs/superpowers/specs/2026-12-30-recordatorios-con-hora-design.md).
-- La aplica Diego a mano; no corre sola. Mientras no esté aplicada, la app no ofrece hora y guarda como siempre.
-- No cambia ninguna fila: los recordatorios que ya existen quedan sin hora, con el aviso diario de las 11.
-- Después de aplicarla y publicar la app falta el reloj: 0012_reloj_recordatorios.sql.
alter table recordatorios add column if not exists hora time;
alter table recordatorios add column if not exists aviso_minutos int check (aviso_minutos between 0 and 525600);
-- instante del próximo aviso, vez a la que corresponde, y vez ya avisada sin marcar "Listo"
alter table recordatorios add column if not exists avisar_en timestamptz;
alter table recordatorios add column if not exists ocurrencia timestamptz;
alter table recordatorios add column if not exists avisado_de timestamptz;
-- desde cuándo falla el envío (para mostrar "Hay un aviso atrasado")
alter table recordatorios add column if not exists demorado_desde timestamptz;
create index if not exists recordatorios_avisar_en_idx on recordatorios (avisar_en) where avisar_en is not null;
