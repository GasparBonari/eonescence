import type { ReactNode } from 'react';

/** Something going on that matters now. The words carry it; colour and icon only make it easy to spot. */
export function Alert({
  tone,
  icon,
  title,
  children,
  testId,
}: {
  tone: 'warn' | 'bad' | 'cold';
  icon: ReactNode;
  title: string;
  children?: ReactNode;
  testId: string;
}) {
  return (
    <div className={`alert ${tone}`} data-testid={testId}>
      {icon}
      <p>
        <strong>{title}</strong> {children}
      </p>
    </div>
  );
}
