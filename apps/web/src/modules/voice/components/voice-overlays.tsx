"use client";

import { Mic, Monitor, Phone, PhoneOff, Smartphone, Video } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button, Modal } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { deviceWord } from "../lib/device";
import { CallPip } from "./call-pip";
import { ClipPlayer } from "./clip-player";
import { Face } from "./face";
import { useVoice } from "./voice-provider";

/** Everything voice puts over the page: the setup notice, the two-device notice, Go live and an incoming call. */
export function VoiceOverlays() {
  return (
    <>
      <NotSetUpDialog />
      <PrejoinDialog />
      <IncomingCallCard />
      <ClipPlayer />
      <CallPip />
    </>
  );
}

function NotSetUpDialog() {
  const { notSetUp, closeNotSetUp, status } = useVoice();
  return (
    <Modal open={notSetUp} onClose={closeNotSetUp} title="Voice is not set up yet" icon={Mic} footer={<Button variant="solid" onClick={closeNotSetUp}>Close notice</Button>}>
      <p className="m-0">Voice rooms, calls and screen streaming start working once a Superadmin connects Cloudflare Realtime. Nothing tries to connect until then.</p>
      {status?.setupUrl ? (
        <p className="m-0 mt-3">
          Setup guide: <code className="type-meta">{status.setupUrl}</code> in the Big Brain repository.
        </p>
      ) : null}
    </Modal>
  );
}

/** The two-device notice (owner decision 2026-11-21), before joining on a second device. */
function PrejoinDialog() {
  const { prejoin, confirmPrejoin, cancelPrejoin } = useVoice();
  const word = prejoin ? deviceWord(prejoin.kind) : "phone";
  const Icon = prejoin?.kind === "phone" || prejoin?.kind === "tablet" ? Smartphone : Monitor;
  return (
    <Modal
      open={prejoin !== null}
      onClose={cancelPrejoin}
      title={`You're already in this room on your ${word}.`}
      icon={Icon}
      className="bb-vc-prejoin"
      footer={
        <>
          <Button onClick={cancelPrejoin}>Not now</Button>
          <Button variant="solid" icon={Mic} onClick={confirmPrejoin}>
            Join here
          </Button>
        </>
      }
    >
      <p className="m-0">If you join here, your {word} stays in the room with its sound and microphone muted.</p>
    </Modal>
  );
}

/** An incoming DM call: a small glass card in the corner that never blocks the page (decision V7). */
function IncomingCallCard() {
  const { incoming, acceptCall, declineCall } = useVoice();
  const router = useRouter();
  if (!incoming) return null;
  // Accepting opens the call straight away, wherever the person was.
  const accept = (camera: boolean) => {
    router.push(routes.voice(incoming.roomId), { scroll: false });
    void acceptCall(camera);
  };
  return (
    <div className="bb-vc-call" role="alertdialog" aria-labelledby="bb-vc-call-t" aria-describedby="bb-vc-call-d">
      <div className="bb-vc-call__who">
        <Face className="bb-vc-face bb-vc-face--ring" name={incoming.caller.name} src={incoming.caller.avatarUrl} />
        <div>
          <b id="bb-vc-call-t">{incoming.caller.name}</b>
          <small id="bb-vc-call-d">is calling you · {incoming.video ? "video" : "voice"}</small>
        </div>
      </div>
      <div className="bb-vc-call__acts">
        <Button variant="danger" icon={PhoneOff} onClick={() => void declineCall()}>
          Decline call
        </Button>
        <Button variant="solid" icon={Phone} onClick={() => accept(false)} data-autofocus>
          Accept call
        </Button>
      </div>
      <div className="bb-vc-call__more">
        <button type="button" className="bb-vc-link" onClick={() => accept(true)}>
          <Video className="bb-ico" aria-hidden />
          Accept with camera
        </button>
        <span>Rings for 30 seconds</span>
      </div>
    </div>
  );
}
