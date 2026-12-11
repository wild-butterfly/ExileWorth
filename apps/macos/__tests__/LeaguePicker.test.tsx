import React from 'react';
import renderer, { act, type ReactTestRenderer } from 'react-test-renderer';
import { permanentLeagues } from '@vaaluation/shared-types';
import type { League } from '@vaaluation/shared-types';
import { LeaguePicker } from '../src/components/LeaguePicker';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const text = (tree: ReactTestRenderer) =>
  tree.root
    .findAll((node) => (node.type as unknown) === 'Text')
    .map((node) => [node.props.children].flat().join(''))
    .join('\n');
/** Pressables by role: the toggle is a button, the leagues are menu items. */
const pressables = (tree: ReactTestRenderer, role: 'button' | 'menuitem') =>
  tree.root.findAll(
    (node) =>
      typeof node.type !== 'string' &&
      node.props.accessibilityRole === role &&
      typeof node.props.onPress === 'function',
    { deep: false },
  );

describe('Price Check league dropdown', () => {
  let tree: ReactTestRenderer;
  afterEach(() => act(() => tree.unmount()));

  it('opens, lists the leagues and saves the one picked', () => {
    const leagues: League[] = ['Vaal Ascent', 'Standard', 'Hardcore'].map((id) => ({
      id,
      text: id,
      realm: 'poe2',
    }));
    const change = jest.fn();
    act(() => {
      tree = renderer.create(
        <LeaguePicker leagues={leagues} selected="Vaal Ascent" onChange={change} />,
      );
    });
    expect(text(tree)).toBe('Vaal Ascent ▾');
    act(() => pressables(tree, 'button')[0]!.props.onPress());
    const options = pressables(tree, 'menuitem');
    expect(options).toHaveLength(3);
    act(() => options[1]!.props.onPress());
    expect(change).toHaveBeenCalledWith('Standard');
    // The menu closes after a choice.
    expect(pressables(tree, 'menuitem')).toHaveLength(0);
  });

  it('explains when only the permanent leagues are known', () => {
    act(() => {
      tree = renderer.create(
        <LeaguePicker
          leagues={permanentLeagues('poe2')}
          selected="Standard"
          onChange={() => {}}
        />,
      );
    });
    act(() => pressables(tree, 'button')[0]!.props.onPress());
    expect(text(tree)).toContain('only the permanent ones');
  });
});
