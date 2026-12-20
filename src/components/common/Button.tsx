import React from 'react';
import { Link } from 'react-router-dom';
import styles from './Button.module.css';

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface SharedProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
  children: React.ReactNode;
}

type ButtonAsButton = SharedProps &
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    to?: undefined;
  };

type ButtonAsLink = SharedProps &
  Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
    to: string;
  };

export type ButtonProps = ButtonAsButton | ButtonAsLink;

function composeClasses(
  variant: ButtonVariant,
  size: ButtonSize,
  fullWidth: boolean,
  extra?: string,
): string {
  return [styles.button, styles[variant], styles[size], fullWidth ? styles.fullWidth : '', extra ?? '']
    .filter(Boolean)
    .join(' ');
}

export function Button(props: ButtonProps) {
  const { variant = 'primary', size = 'md', fullWidth = false, className, children } = props;
  const composed = composeClasses(variant, size, fullWidth, className);

  if (typeof props.to === 'string') {
    const {
      to,
      variant: _v,
      size: _s,
      fullWidth: _fw,
      className: _cn,
      children: _ch,
      ...anchorProps
    } = props;
    return (
      <Link to={to} className={composed} {...anchorProps}>
        {children}
      </Link>
    );
  }

  const {
    type = 'button',
    variant: _v,
    size: _s,
    fullWidth: _fw,
    className: _cn,
    children: _ch,
    to: _to,
    ...buttonProps
  } = props;

  return (
    <button type={type} className={composed} {...buttonProps}>
      {children}
    </button>
  );
}
