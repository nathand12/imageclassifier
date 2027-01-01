import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../../mocks/server'
import { renderApp, signInTestUser } from '../../test/renderApp'

// The test user has spotted the American Robin and the Northern Cardinal.
const main = () => within(screen.getByRole('main'))
const pill = (name: RegExp) => screen.findByRole('button', { name })

describe('Spotted', () => {
  it('opens from the counter and shows every family with its progress', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/')
    await user.click(await screen.findByRole('link', { name: /^SPOTTED 2 \/ \d+/ }))
    expect(
      await screen.findByRole('heading', { level: 1, name: /^Spotted · 2 of \d+ birds$/ }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'SPOTTED' })).toHaveAttribute('aria-current', 'page')

    const thrushes = await pill(/^.*Thrushes.* 1 of \d+$/)
    expect(thrushes).toHaveAttribute('aria-expanded', 'false')
    await user.click(thrushes)
    const robin = main().getByRole('link', { name: /American Robin/ })
    expect(robin).toHaveAttribute('href', '/birds/turdus_migratorius')
    expect(robin).toHaveTextContent(/× · last Jan \d+, 2027/)
    await user.click(thrushes)
    expect(main().queryByRole('link', { name: /American Robin/ })).not.toBeInTheDocument()
  })

  it('shows only the spotted birds, or only those that are left', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/spotted')
    await user.click(await pill(/^Spotted 2$/))
    const names = main()
      .getAllByRole('link', { name: /last/ })
      .map((link) => link.getAttribute('href'))
    expect(names.sort()).toEqual(['/birds/cardinalis_cardinalis', '/birds/turdus_migratorius'])
    expect(main().queryByText('Not yet')).not.toBeInTheDocument()

    await user.click(await pill(/^Left to find \d+$/))
    await user.click(await pill(/^Open all$/))
    expect(main().getAllByText('Not yet').length).toBeGreaterThan(10)
    expect(main().queryByRole('link', { name: /American Robin/ })).not.toBeInTheDocument()
    await user.click(await pill(/^Close all$/))
    expect(main().queryByText('Not yet')).not.toBeInTheDocument()
  })

  it('finds a bird, and narrows the list to a place', async () => {
    const user = userEvent.setup()
    signInTestUser()
    renderApp('/spotted')
    const find = await screen.findByLabelText('Bird or family')
    await pill(/^All birds \d+$/)
    await user.type(find, 'robin')
    expect(main().getByRole('link', { name: /American Robin/ })).toBeInTheDocument()
    await user.type(find, 'zzz')
    await user.click(await pill(/^Show all birds$/))
    await user.selectOptions(screen.getByLabelText('Where it lives'), 'Ohio')
    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /^Spotted · \d+ of \d+ birds in Ohio$/,
      }),
    ).toBeInTheDocument()
  })

  it('says so when the list does not load, and tries again', async () => {
    const user = userEvent.setup()
    signInTestUser()
    server.use(http.get('/api/birds', () => HttpResponse.json({}, { status: 500 })))
    renderApp('/spotted')
    expect(await screen.findByText("The bird list didn't load.")).toBeInTheDocument()
    server.resetHandlers()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await pill(/^Spotted 2$/)).toBeInTheDocument()
  })
})
