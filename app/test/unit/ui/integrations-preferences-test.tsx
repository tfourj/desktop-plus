import assert from 'node:assert'
import { describe, it } from 'node:test'
import * as React from 'react'
import { Integrations } from '../../../src/ui/preferences/integrations'
import { Default as DefaultShell } from '../../../src/lib/shells'
import { defaultCopyPathNormalization } from '../../../src/models/copy-path-normalization'
import { fireEvent, render, screen } from '../../helpers/ui/render'

const noop = () => {}
const customIntegration = { path: '', arguments: '' }

const renderIntegrations = (secondaryExternalEditor: string | null) => {
  const changes: Array<string | null> = []
  render(
    <Integrations
      availableEditors={['Visual Studio Code', 'Xcode']}
      selectedExternalEditor="Visual Studio Code"
      secondaryExternalEditor={secondaryExternalEditor}
      availableShells={[DefaultShell]}
      selectedShell={DefaultShell}
      useCustomEditor={false}
      customEditor={customIntegration}
      useSystemDefaultProgram={false}
      useCustomShell={false}
      customShell={customIntegration}
      copilotAppPath=""
      branchPresetScript={customIntegration}
      copyPathNormalization={defaultCopyPathNormalization}
      onSelectedEditorChanged={noop}
      onSecondaryEditorChanged={editor => changes.push(editor)}
      onSelectedShellChanged={noop}
      onUseCustomEditorChanged={noop}
      onCustomEditorChanged={noop}
      onUseSystemDefaultProgramChanged={noop}
      onUseCustomShellChanged={noop}
      onCustomShellChanged={noop}
      onCopilotAppPathChanged={noop}
      onBranchPresetScriptChanged={noop}
      onCopyPathNormalizationChanged={noop}
    />
  )
  const select = screen.getByRole('combobox', { name: /second editor/i })
  assert.ok(select instanceof HTMLSelectElement)
  return { select, changes }
}

describe('Integrations second editor', () => {
  it('is off by default and reports the chosen editor', () => {
    const { select, changes } = renderIntegrations(null)
    assert.strictEqual(select.value, '')

    fireEvent.change(select, { target: { value: 'Xcode' } })
    assert.deepStrictEqual(changes, ['Xcode'])
  })

  it('can be turned off again', () => {
    const { select, changes } = renderIntegrations('Xcode')
    assert.strictEqual(select.value, 'Xcode')

    fireEvent.change(select, { target: { value: '' } })
    assert.deepStrictEqual(changes, [null])
  })
})
