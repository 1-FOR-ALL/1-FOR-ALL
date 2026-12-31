import { Button } from '../../components/ui/Button'
import { FieldError } from '../../components/ui/FieldError'
import { BroadcastFormFields } from './BroadcastFormFields'
import { useBroadcastTabs } from './broadcastTabsContext'
import { useBroadcasts } from './broadcastsContext'
import { PageHeader } from './PageHeader'
import { PublishSuccessDialog, ReplaceDialog } from './PublishDialogs'
import { EMPTY_FORM, useBroadcastForm } from './useBroadcastForm'
import { usePublishFlow } from './usePublishFlow'

/** 建立廣播（畫板 2、2-2、2-3、2-4） */
export function CreateBroadcastPage() {
  const { now, trustLocalClock, activeBroadcasts } = useBroadcasts()
  const { getDraft, saveDraft, requestClose, closeTab } = useBroadcastTabs()
  const form = useBroadcastForm({
    initial: EMPTY_FORM,
    draft: getDraft('new'),
    onChange: (values, dirty) => saveDraft('new', values, dirty),
  })
  const flow = usePublishFlow(form, 'create', 'new')

  return (
    <section className="flex flex-col gap-6 px-8 py-8">
      <PageHeader title="建立廣播" />
      <BroadcastFormFields values={form.values} errors={form.errors} setField={form.setField} now={trustLocalClock ? now : null} />
      <div className="mt-6 flex items-center justify-end gap-2">
        {flow.formNotice && (
          <div className="mr-auto">
            <FieldError>{flow.formNotice}</FieldError>
          </div>
        )}
        <Button variant="secondary" onClick={() => requestClose('new')}>
          取消
        </Button>
        <Button onClick={flow.submit}>發布廣播</Button>
      </div>

      {flow.replacing && (
        <ReplaceDialog
          broadcasts={activeBroadcasts}
          now={now}
          notice={flow.replaceNotice}
          onCancel={flow.cancelReplace}
          onConfirm={flow.confirmReplace}
        />
      )}
      {flow.created && <PublishSuccessDialog broadcast={flow.created} now={new Date()} onConfirm={() => closeTab('new')} />}
    </section>
  )
}
