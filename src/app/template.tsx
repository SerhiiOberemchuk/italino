import { ViewTransition, type ReactNode } from "react";

/** Шапка й футер залишаються на місці; вміст сторінки м’яко змінюється. */
export default function Template({ children }: { children: ReactNode }) {
  return <ViewTransition enter="page-enter" exit="page-exit" default="none">{children}</ViewTransition>;
}
