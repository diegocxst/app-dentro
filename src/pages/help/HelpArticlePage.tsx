import { Link, useParams } from 'react-router'
import { HelpArticleBody } from '@/components/help/HelpArticleBody'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { buttonClasses } from '@/components/ui/button-styles'
import { articleQuestion, findArticle, HELP_PATH } from '@/lib/help'
import { newTicketHref } from '@/lib/support'
import { PageHeader } from '@/pages/PageHeader'
import { useWorkspace } from '@/workspace/workspace-context'

/** Un artículo de la guía (M15-B2-B). */
export function HelpArticlePage() {
  const { id } = useParams()
  const { active } = useWorkspace()
  const role = active?.role
  const article = findArticle(id, role)
  const back = (
    <Link to={HELP_PATH} className="mb-3 inline-flex min-h-11 items-center text-caption font-semibold text-violet">
      Volver a la guía
    </Link>
  )
  if (!article) {
    return (
      <>
        {back}
        <EmptyState
          icon="ayuda"
          title="No encontramos este artículo"
          description="Puede que no exista o que no sea para tu rol."
          action={
            <Link to={HELP_PATH} className={buttonClasses('primary')}>
              Ver la guía
            </Link>
          }
        />
      </>
    )
  }
  return (
    <>
      {back}
      <PageHeader eyebrow="Guía" title={article.title} />
      <Card className="max-w-3xl">
        <HelpArticleBody article={article} role={role} />
      </Card>
      <p className="mt-6 flex flex-wrap items-center gap-x-2 text-ui text-ink-muted">
        ¿No resolvió tu duda?
        <Link to={newTicketHref(articleQuestion(article))} className="inline-flex min-h-11 items-center font-semibold text-violet">
          Escríbenos
        </Link>
      </p>
    </>
  )
}
