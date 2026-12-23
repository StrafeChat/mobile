/** A bot's "Add to Space", for the profile sheet and the full profile. */
import { useEffect, useState } from 'react';
import { getPublicApplication } from '@web/api/developers';
import { botClientId } from '@web/stores/botInstall';
import { isRemoteUser } from '@web/stores/instance';

interface BotSubject {
  userId: string;
  originId?: string;
  homeDomain?: string;
  bot?: boolean;
  deleted?: boolean;
}

/**
 * The client id to add this bot by, or null when there is nothing to offer. A bot of this
 * instance is offered once its application resolves as public. One from another instance has no
 * application here to look up: its home answers when the consent screen opens.
 */
export function useAddableBot(subject: BotSubject | null | undefined): string | null {
  const isBot = !!subject?.bot && !subject.deleted;
  const remote = isBot && isRemoteUser({ home_domain: subject.homeDomain });
  const localId = isBot && !remote ? subject.userId : null;
  const [publicId, setPublicId] = useState<string | null>(null);
  useEffect(() => {
    setPublicId(null);
    if (!localId) return;
    let live = true;
    getPublicApplication(localId)
      .then((app) => {
        if (live && app?.has_bot && app.bot_public) setPublicId(localId);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [localId]);
  if (remote) return botClientId(subject);
  return localId && publicId === localId ? localId : null;
}
