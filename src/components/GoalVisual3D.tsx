import React from 'react';
import type { GoalVisualStyle, GoalVisualType } from '../types';
import type { CurrencyBreakdownItem } from '../utils/currencyDetails';
import { sanitizeGoalVisualStyle, sanitizeGoalVisualType } from '../utils/goalVisual';
import { GoalModel3D } from './GoalModel3D';
import { SavingsJar3D } from './SavingsJar3D';

interface GoalVisual3DProps {
  visualType?: GoalVisualType;
  visualStyle?: GoalVisualStyle;
  fillRatio: number;
  region: 'PH' | 'TW';
  isDark: boolean;
  balanceAmount?: number;
  depositPulse: {
    key: number;
    amount: number;
    targetAmount: number;
    breakdown?: CurrencyBreakdownItem[];
  } | null;
  replayKey?: number;
  label: string;
  size?: 'compact' | 'hero';
  className?: string;
}

export const GoalVisual3D: React.FC<GoalVisual3DProps> = ({
  visualType,
  visualStyle,
  fillRatio,
  region,
  isDark,
  balanceAmount = 0,
  depositPulse,
  replayKey = 0,
  label,
  size = 'hero',
  className = '',
}) => {
  const safeType = sanitizeGoalVisualType(visualType);
  const safeStyle = sanitizeGoalVisualStyle(visualStyle);
  if (safeType === 'jar') {
    return (
      <SavingsJar3D
        fillRatio={fillRatio}
        region={region}
        visualStyle={safeStyle}
        isDark={isDark}
        balanceAmount={balanceAmount}
        depositPulse={depositPulse}
        replayKey={replayKey}
        label={label}
        size={size}
        className={className}
      />
    );
  }

  return (
    <GoalModel3D
      visualType={safeType}
      visualStyle={safeStyle}
      fillRatio={fillRatio}
      region={region}
      isDark={isDark}
      depositPulse={depositPulse}
      replayKey={replayKey}
      label={label}
      size={size}
      className={className}
    />
  );
};
