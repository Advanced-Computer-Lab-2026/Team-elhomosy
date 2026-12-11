/**
 * The marker on what Hey Slotify filled in (phase 4): pages put className "hs-suggested" on the filled element and this
 * tag inside it, until the change is saved or reset (assistant:refresh / assistant:reset). Tokens only (assistant.css).
 */
export default function SuggestedTag() {
  return <span className="hs-suggested__tag">Suggested by Hey Slotify</span>;
}
