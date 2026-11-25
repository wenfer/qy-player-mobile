import React from 'react';
import {
  SelectDropdownModal,
  SelectDropdownOption,
} from '../components/common/SelectDropdownModal';

jest.mock('@expo/vector-icons', () => ({
  MaterialCommunityIcons: 'MaterialCommunityIcons',
}));

function collectElements(node: unknown, predicate: (el: React.ReactElement<any>) => boolean): React.ReactElement<any>[] {
  const results: React.ReactElement<any>[] = [];
  if (!node) return results;
  if (Array.isArray(node)) {
    for (const child of node) {
      results.push(...collectElements(child, predicate));
    }
    return results;
  }
  if (React.isValidElement<any>(node)) {
    if (predicate(node)) {
      results.push(node);
    }
    if (node.props?.children) {
      results.push(...collectElements(node.props.children, predicate));
    }
  }
  return results;
}

describe('SelectDropdownModal', () => {
  const options: SelectDropdownOption<'quality' | 'speed' | 'balanced'>[] = [
    { value: 'quality', label: '画质优先' },
    { value: 'speed', label: '低延迟优先' },
    { value: 'balanced', label: '均衡' },
  ];

  it('returns null when visible is false', () => {
    const result = SelectDropdownModal({
      visible: false,
      title: '多版本偏好',
      options,
      selectedValue: 'quality',
      onSelect: jest.fn(),
      onClose: jest.fn(),
    });
    expect(result).toBeNull();
  });

  it('renders options and triggers onSelect + onClose when an option is pressed', () => {
    const onSelect = jest.fn();
    const onClose = jest.fn();

    const tree = SelectDropdownModal({
      visible: true,
      title: '多版本偏好',
      options,
      selectedValue: 'quality',
      onSelect,
      onClose,
    });

    expect(tree).not.toBeNull();
    expect(React.isValidElement(tree)).toBe(true);

    const pressableRows = collectElements(
      tree,
      (el) => typeof el.props?.onPress === 'function' && typeof el.props?.activeOpacity === 'number'
    );
    expect(pressableRows).toHaveLength(3);

    pressableRows[1].props.onPress();
    expect(onSelect).toHaveBeenCalledWith('speed');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
