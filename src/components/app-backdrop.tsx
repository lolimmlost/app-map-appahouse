/**
 * The glass design's soft glow, fixed behind the whole app: aidj's brand violet top-left and cyan
 * top-right (aidj tints these from the playing song's cover; APPMAP keeps them still). Glass cards
 * float over it. Purely decorative.
 */
export function AppBackdrop() {
    return (
        <div
            aria-hidden
            className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        >
            <div
                className="absolute left-[4%] top-[-22%] size-[70vw] max-h-[720px] max-w-[720px] rounded-full opacity-30 blur-[130px] dark:opacity-35"
                style={{ background: "var(--glow-a)" }}
            />
            <div
                className="absolute right-[-10%] top-[6%] size-[56vw] max-h-[560px] max-w-[560px] rounded-full opacity-25 blur-[130px] dark:opacity-20"
                style={{ background: "var(--glow-b)" }}
            />
        </div>
    )
}
