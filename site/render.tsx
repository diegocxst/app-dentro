import { renderToStaticMarkup } from 'react-dom/server'
import { LandingPage } from './LandingPage'

export const renderLanding = (appUrl: string) => renderToStaticMarkup(<LandingPage appUrl={appUrl} />)
