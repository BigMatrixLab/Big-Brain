import { LoadingRegion, Skeleton } from "@big-brain/ui";

/** While a meeting room loads: the room's own shape (name at the top, then its name, a line and Join in the middle). */
export function RoomSkeleton() {
  return (
    <LoadingRegion label="Loading the meeting room" className="bb-vc-split">
      <div className="bb-vc-callview bb-vc-room is-lobby" aria-hidden>
        <div className="bb-vc-top">
          <Skeleton shape="avatar" width={18} />
          <Skeleton width={140} height={14} />
        </div>
        <div className="bb-vc-lobby">
          <Skeleton width={220} height={28} />
          <Skeleton width={180} height={14} className="mt-1" />
          <Skeleton shape="block" width={128} height={40} className="mt-4" />
        </div>
      </div>
    </LoadingRegion>
  );
}
