import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { BroadcastFormFields } from './BroadcastFormFields'
import { useBroadcastTabs } from './broadcastTabsContext'
import { useBroadcasts } from './broadcastsContext'
import { PageHeader } from './PageHeader'
import { PublishSuccessDialog, ReplaceDialog } from './PublishDialogs'
import { MAX_ACTIVE_BROADCASTS, type Broadcast } from './types'
import { EMPTY_FORM, useBroadcastForm } from './useBroadcastForm'

/** 建立廣播（畫板 2、2-2、2-3、2-4） */
export function CreateBroadcastPage() {
  const { now, activeBroadcasts, createBroadcast, replaceAndCreate } = useBroadcasts()
  const { getDraft, saveDraft, requestClose, closeTab } = useBroadcastTabs()
  const form = useBroadcastForm({
    initial: EMPTY_FORM,
    draft: getDraft('new'),
    onChange: (values, dirty) => saveDraft('new', values, dirty),
  })
  const [replacing, setReplacing] = useState(false)
  const [created, setCreated] = useState<Broadcast | null>(null)

  const submit = () => {
    if (!form.validate({ now: new Date(), mode: 'create' })) return
    if (activeBroadcasts.length >= MAX_ACTIVE_BROADCASTS) setReplacing(true)
    else setCreated(createBroadcast(form.values))
  }

  return (
    <section className="flex flex-col gap-6 px-8 py-8">
      <PageHeader title="建立廣播" />
      <BroadcastFormFields values={form.values} errors={form.errors} setField={form.setField} now={now} />
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={() => requestClose('new')}>
          取消
        </Button>
        <Button onClick={submit}>發布廣播</Button>
      </div>

      {replacing && (
        <ReplaceDialog
          broadcasts={activeBroadcasts}
          now={now}
          onCancel={() => setReplacing(false)}
          onConfirm={(replaceId) => {
            setReplacing(false)
            // 取代視窗可能開了一段時間：用按下確認的當下時間重新檢查，時間已過就回到表單顯示錯誤，保留原廣播
            if (!form.validate({ now: new Date(), mode: 'create' })) return
            setCreated(replaceAndCreate(replaceId, form.values))
          }}
        />
      )}
      {created && <PublishSuccessDialog broadcast={created} now={new Date()} onConfirm={() => closeTab('new')} />}
    </section>
  )
}
