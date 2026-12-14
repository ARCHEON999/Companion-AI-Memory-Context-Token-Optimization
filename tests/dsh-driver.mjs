// Test host only. Never shipped inside the plugin.
export const name = 'companion-test-driver'
export const inject = ['commands', 'agents']
export function apply(ctx) {
  ctx.on('agent/created', async ({ agent }) => {
    if (process.env.DSH_TEST_CONTROL==='1') {
      agent.ctx.tools.restrict({allow:[]})
      agent.ctx.tools.guard(()=>'Text only')
    }
    for (const line of JSON.parse(process.env.DSH_TEST_LINES || '[]')) {
      const reply = await ctx.commands.execute(agent, line, [], new AbortController().signal)
      if (reply?.result.kind !== 'success') throw new Error('Command failed: ' + JSON.stringify(reply))
      console.error('Command checked:', reply.result.text)
    }
    console.error('Session:', agent.session.id)
  })
}
