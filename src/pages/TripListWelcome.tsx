import type { ReactNode } from 'react'
import styled from 'styled-components'
import { BookIcon, ExpensesIcon, MapIcon } from '../app/icons.tsx'
import { useT } from '../lib/i18n.ts'
import { color, dayColors, font, fontSize, fontWeight, lineHeight, media, radius, space } from '../styles/tokens.ts'

// The trip list before there is any trip (2026-12-15): the first screen most visitors see, so it says
// what Tripfolio is — a title, one line, the New trip button and three things it does — instead of an
// empty box. A drawing of a route with pins and a receipt sits beside it on wide screens.

const Hero = styled.section`
  display: grid;
  gap: ${space.xl}px;
  align-items: center;
  padding: ${space.xl}px;
  border: 1px solid ${color.line};
  border-radius: ${radius.cover}px;
  background: ${color.card};
  @media ${media.tablet} {
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
    padding: ${space.xxl}px ${space.xxxl}px;
  }
`

const Copy = styled.div`
  display: grid;
  gap: ${space.md}px;
  justify-items: start;
`

const Title = styled.h1`
  margin: 0;
  font-family: ${font.display};
  font-size: ${fontSize.xl}px;
  font-weight: ${fontWeight.heavy};
  line-height: ${lineHeight.heading};
  letter-spacing: -0.01em;
  @media ${media.tablet} {
    font-size: ${fontSize.xxl + 6}px;
  }
`

const Lead = styled.p`
  margin: 0 0 ${space.sm}px;
  max-width: 44ch;
  color: ${color.muted};
  font-size: ${fontSize.md}px;
`

const Art = styled.svg`
  display: none;
  width: 100%;
  max-width: 360px;
  height: auto;
  justify-self: center;
  @media ${media.tablet} {
    display: block;
  }
`

const Features = styled.ul`
  display: grid;
  gap: ${space.md}px;
  margin: 0;
  padding: 0;
  list-style: none;
  @media ${media.tablet} {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
`

const Feature = styled.li`
  display: grid;
  grid-template-columns: auto 1fr;
  grid-template-rows: auto 1fr;
  gap: ${space.xs}px ${space.md}px;
  align-items: start;
  padding: ${space.lg}px;
  border: 1px solid ${color.line};
  border-radius: ${radius.card}px;
  background: ${color.card};
`

const Chip = styled.span<{ $tint: string }>`
  grid-row: span 2;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: ${radius.control}px;
  background: ${({ $tint }) => $tint};
  color: ${color.fjordInk};
`

const FeatureTitle = styled.h2`
  margin: 0;
  font-size: ${fontSize.body}px;
  font-weight: ${fontWeight.bold};
`

const FeatureBody = styled.p`
  margin: 0;
  color: ${color.muted};
  font-size: ${fontSize.sm + 1}px;
`

const Note = styled.p`
  margin: 0;
  color: ${color.muted};
  font-size: ${fontSize.sm}px;
`

/** Only for the eye: a dotted route between three day-colored pins, over a soft map, and a receipt */
function RouteDrawing() {
  const pin = (x: number, y: number, fill: string) => (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 0s-14-12-14-23a14 14 0 0 1 28 0C14-12 0 0 0 0Z" fill={fill} />
      <circle cx="0" cy="-23" r="5" fill={color.card} />
    </g>
  )
  return (
    <Art viewBox="0 0 360 240" aria-hidden="true" focusable="false">
      <rect x="8" y="16" width="300" height="208" rx="22" fill={color.glacier} />
      <path d="M8 150c60-30 90 20 150-10s90-50 150-20" stroke={color.card} strokeWidth="10" fill="none" opacity="0.7" />
      <path d="M150 16c-10 60 20 110-10 208" stroke={color.card} strokeWidth="6" fill="none" opacity="0.5" />
      <path
        d="M60 176C90 120 130 150 160 112S230 70 250 70"
        stroke={color.fjord}
        strokeWidth="3"
        strokeDasharray="2 9"
        strokeLinecap="round"
        fill="none"
      />
      {pin(60, 184, dayColors[0])}
      {pin(160, 118, dayColors[1])}
      {pin(250, 76, dayColors[2])}
      <g transform="translate(262 128) rotate(6)">
        <path d="M0 0h80v96l-10-7-10 7-10-7-10 7-10-7-10 7-10-7-10 7Z" fill={color.card} stroke={color.line} strokeWidth="2" />
        <path d="M14 22h52M14 38h52M14 54h30" stroke={color.muted} strokeWidth="4" strokeLinecap="round" opacity="0.5" />
        <circle cx="60" cy="70" r="11" fill={color.tussock} />
      </g>
    </Art>
  )
}

export function TripListWelcome({ action, footer }: { action: ReactNode; footer?: ReactNode }) {
  const t = useT()
  const features = [
    { icon: <MapIcon />, tint: color.glacier, title: t('trips.empty.plan.title'), body: t('trips.empty.plan.body') },
    { icon: <ExpensesIcon />, tint: color.tussockSoft, title: t('trips.empty.wallet.title'), body: t('trips.empty.wallet.body') },
    { icon: <BookIcon />, tint: color.glacier, title: t('trips.empty.recap.title'), body: t('trips.empty.recap.body') },
  ]
  return (
    <>
      <Hero aria-labelledby="welcome-title">
        <Copy>
          <Title id="welcome-title">{t('trips.empty.title')}</Title>
          <Lead>{t('trips.empty.lead')}</Lead>
          {action}
        </Copy>
        <RouteDrawing />
      </Hero>
      <Features>
        {features.map((feature) => (
          <Feature key={feature.title}>
            <Chip $tint={feature.tint}>{feature.icon}</Chip>
            <FeatureTitle>{feature.title}</FeatureTitle>
            <FeatureBody>{feature.body}</FeatureBody>
          </Feature>
        ))}
      </Features>
      <Note>{t('trips.empty.body')}</Note>
      {footer}
    </>
  )
}
