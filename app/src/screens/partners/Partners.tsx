import { useCallback, useEffect, useState } from 'react';
import { currentKeyPair } from '../../lib/keys';
import { PARTNERS_TEXTS, type PartnersView, loadPartners, partnersActions } from '../../lib/partners';
import type { MemberProfile } from '../../lib/session';
import { supabase } from '../../lib/supabase';
import styles from './Partners.module.css';
import { PartnersBoard } from './PartnersBoard';
import { type PartnersDialog, PartnersDialogs } from './PartnersDialogs';

/**
 * SOC-01 · Socios: el montaje, a mano (`add-trade-circles` 4.1). Carga la vista, abre y cierra diálogos, llama a
 * las acciones de `lib/partners.ts` y recarga. Lo que se pinta lo escriben `PartnersBoard` y `PartnersDialogs`
 * (el Coder, `harness/tasks/SOC-01.json`).
 *
 * Escrito por Claude Code (Opus 5.5).
 */
export function Partners({ profile }: { profile: MemberProfile }) {
  const [view, setView] = useState<PartnersView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<PartnersDialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invitationLink, setInvitationLink] = useState<string | null>(null);

  const recarga = useCallback(async () => {
    try {
      setView(await loadPartners(supabase, { memberId: profile.id, orgId: profile.orgId, role: profile.role }));
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, [profile.id, profile.orgId, profile.role]);

  useEffect(() => {
    void recarga();
  }, [recarga]);

  const abre = (d: PartnersDialog) => {
    setError(null);
    setInvitationLink(null);
    setDialog(d);
  };

  /** Una acción: deshabilita, llama, recarga y cierra; si la base la rechaza, el diálogo enseña su mensaje. */
  const ejecuta = async (accion: () => Promise<unknown>, cerrar = true) => {
    setBusy(true);
    setError(null);
    try {
      await accion();
      if (cerrar) setDialog(null);
      await recarga();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (loadError)
    return (
      <div className={styles.screen}>
        <p role="alert">{loadError}</p>
      </div>
    );
  if (!view)
    return (
      <div className={styles.screen}>
        <p role="status">{PARTNERS_TEXTS.loading}</p>
      </div>
    );

  return (
    <div className={styles.screen}>
      <PartnersBoard
        view={view}
        myOrgName={profile.orgName}
        busy={busy}
        onCreate={() => abre({ kind: 'create' })}
        onInvite={() => abre({ kind: 'invite' })}
        onAcceptFormation={(id) => void ejecuta(() => partnersActions.acceptCircle(supabase, id))}
        onDeclineFormation={(id) => void ejecuta(() => partnersActions.declineCircle(supabase, id))}
        onDeliverKey={(delivery) => abre({ kind: 'deliver', delivery })}
        onVote={(vote, yes) => void ejecuta(() => partnersActions.vote(supabase, vote.kind, vote.id, yes))}
        onPropose={(circle) => abre({ kind: 'propose', circle })}
        onLeave={(circle) => abre({ kind: 'leave', circle })}
        onExpel={(circle, member) => abre({ kind: 'expel', circle, member })}
      />
      <PartnersDialogs
        dialog={dialog}
        view={view}
        busy={busy}
        error={error}
        invitationLink={invitationLink}
        onClose={() => setDialog(null)}
        onCreate={(name, orgIds) => void ejecuta(() => partnersActions.createCircle(supabase, name, orgIds))}
        onInvite={(circleId) =>
          void ejecuta(async () => {
            const r = await partnersActions.inviteThirdParty(supabase, circleId, window.location.origin);
            setInvitationLink(r.link);
          }, false)
        }
        onPropose={(circleId, orgId) => void ejecuta(() => partnersActions.proposeAdmission(supabase, circleId, orgId))}
        onExpel={(circleId, orgId) => void ejecuta(() => partnersActions.proposeExpulsion(supabase, circleId, orgId))}
        onLeave={(circleId) => void ejecuta(() => partnersActions.leaveCircle(supabase, circleId))}
        onDeliver={(circleId, orgId) =>
          void ejecuta(async () => {
            const keyPair = currentKeyPair();
            if (!keyPair) throw new Error('Tu clave no está cargada en esta sesión: vuelve a entrar.');
            await partnersActions.deliverKey(supabase, circleId, orgId, {
              memberId: profile.id,
              orgId: profile.orgId,
              keyPair,
            });
          })
        }
      />
    </div>
  );
}
