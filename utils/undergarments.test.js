import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyUndergarmentField,
  formatUndergarmentDescription,
  normalizeCharacterUndergarments,
  readUndergarmentSelection,
} from './undergarments.js';

describe('undergarment selection', () => {
  it('keeps CharacterForm selections instead of substituting Boxers / Standard / Neutral', () => {
    const profile = applyUndergarmentField(
      applyUndergarmentField(
        applyUndergarmentField(
          {
            undergarmentType: 'Boxers',
            undergarmentFit: 'Standard',
            undergarmentStyle: 'Neutral',
          },
          'undergarmentType',
          'Boxer briefs'
        ),
        'undergarmentFit',
        'Loose'
      ),
      'undergarmentStyle',
      'Matte black'
    );

    assert.deepEqual(readUndergarmentSelection(profile), {
      undergarmentType: 'Boxer briefs',
      undergarmentFit: 'Loose',
      undergarmentStyle: 'Matte black',
    });
    assert.equal(
      formatUndergarmentDescription(profile),
      'Boxer briefs, Loose fit, Matte black'
    );
    assert.doesNotMatch(formatUndergarmentDescription(profile), /Boxers, Standard fit, Neutral/);
  });

  it('reads snake_case and nested LLM undergarment fields', () => {
    assert.deepEqual(
      readUndergarmentSelection(
        {
          undergarment_type: 'Boxer briefs',
          undergarment_fit: 'Loose',
          undergarment_style: 'Matte black',
        },
        { coerceUnknown: true }
      ),
      {
        undergarmentType: 'Boxer briefs',
        undergarmentFit: 'Loose',
        undergarmentStyle: 'Matte black',
      }
    );

    assert.deepEqual(
      readUndergarmentSelection(
        {
          undergarments: { type: 'Boxer briefs', fit: 'Loose fit', style: 'Matte black' },
        },
        { coerceUnknown: true }
      ),
      {
        undergarmentType: 'Boxer briefs',
        undergarmentFit: 'Loose',
        undergarmentStyle: 'Matte black',
      }
    );
  });

  it('normalizes saved profiles that are missing undergarment fields without inventing Boxers', () => {
    const normalized = normalizeCharacterUndergarments({
      name: 'Saved Khalil',
      wardrobe: 'leather jacket, jeans, boots',
    });
    assert.equal(normalized.undergarmentType, '');
    assert.equal(normalized.undergarmentFit, '');
    assert.equal(normalized.undergarmentStyle, '');
    assert.equal(normalized.name, 'Saved Khalil');
  });
});
