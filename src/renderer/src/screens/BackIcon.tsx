// The chevron on "back" buttons. It takes the button's text colour and scales with its font size.
export function BackIcon(): React.JSX.Element {
  return (
    <svg width="1.35em" height="1.35em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, marginLeft: '-0.3em' }}>
      <path d="M15 18l-6-6 6-6" />
    </svg>
  )
}

// Lays the icon and the label side by side; spread into a back button's style.
export const backButtonLayout = { display: 'inline-flex', alignItems: 'center', gap: '0.15em' } as const
