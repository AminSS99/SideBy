/**
 * Defensive guard for third-party DOM edits (SIDEBY-E).
 *
 * Browser translators (e.g. Chrome's page translation) and some extensions
 * move or wrap text nodes that React owns. React then calls removeChild /
 * insertBefore with a node whose parent changed and the browser throws
 * "NotFoundError: The node to be removed is not a child of this node", which
 * unmounts the whole app into the global error screen. This is the workaround
 * documented in facebook/react#11538: when the parent no longer matches, skip
 * the operation instead of crashing. Calls with a matching parent are
 * untouched, so React's normal DOM updates behave exactly as before.
 */
let installed = false;

export function installDomMutationGuard(target: typeof globalThis = globalThis): boolean {
  const NodeCtor = (target as { Node?: typeof Node }).Node;
  if (installed || typeof NodeCtor !== "function" || !NodeCtor.prototype) return false;
  installed = true;

  const proto = NodeCtor.prototype;
  const originalRemoveChild = proto.removeChild;
  const originalInsertBefore = proto.insertBefore;

  proto.removeChild = function removeChild<T extends Node>(this: Node, child: T): T {
    if (child && child.parentNode !== this) {
      console.warn("Skipped removeChild for a node moved by a translator or extension.");
      return child;
    }
    return originalRemoveChild.call(this, child) as T;
  };

  proto.insertBefore = function insertBefore<T extends Node>(this: Node, newNode: T, referenceNode: Node | null): T {
    if (referenceNode && referenceNode.parentNode !== this) {
      console.warn("Skipped insertBefore with a reference node moved by a translator or extension.");
      return newNode;
    }
    return originalInsertBefore.call(this, newNode, referenceNode) as T;
  };

  return true;
}

/** Test-only: allow a fresh install against another global. */
export const resetDomMutationGuardForTests = () => {
  installed = false;
};
