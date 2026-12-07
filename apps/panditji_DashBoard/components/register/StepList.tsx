// apps/panditji_DashBoard/components/register/StepList.tsx
//
// The four registration steps on the navy panel: done (gold tick + what was
// entered), current (highlighted) and still to come.

import Icon from "../ui/Icon";
import type { Step } from "../../lib/register";
import type { RegisterText } from "../../lib/registerText";

interface StepListProps {
  t: RegisterText;
  current: Step;
  /** What was entered on each finished step, e.g. "+91 98765 43210 · verified". */
  done?: Partial<Record<Step, string>>;
}

export default function StepList({ t, current, done = {} }: StepListProps) {
  return (
    <ol aria-label={t.subtitle} className="flex flex-col gap-1.5">
      {t.steps.map((s, i) => {
        const n = (i + 1) as Step;
        const isDone = n < current;
        const isCurrent = n === current;
        return (
          <li
            key={s.title}
            aria-current={isCurrent ? "step" : undefined}
            className={`flex items-center gap-3.5 rounded-xl px-3.5 py-3 ${isCurrent ? "bg-gold/15" : ""}`}
          >
            <span
              className={`flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full text-[15px] font-bold ${
                isDone || isCurrent ? "bg-gold text-navy" : "border-[1.5px] border-white/45 font-semibold text-white"
              }`}
            >
              {isDone ? <Icon name="check" size={18} strokeWidth={2.6} /> : n}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className={`text-[15px] ${isCurrent ? "font-semibold" : "font-medium"}`}>{s.title}</span>
              <span className={`truncate text-[13px] ${isCurrent ? "text-gold" : "text-[#C9D1E4]"}`}>
                {isCurrent ? t.youAreHere : (isDone && done[n]) || s.hint}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
