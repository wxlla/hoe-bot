const {
  ContainerBuilder,
  MessageFlags,
  SeparatorBuilder,
  TextDisplayBuilder,
} = require('discord.js');

function parseColor(value, fallback = 0x8B5CF6) {
  const normalized = String(value || '').replace(/^#/, '');
  if (!/^[\da-fA-F]{6}$/.test(normalized)) return fallback;
  return Number.parseInt(normalized, 16);
}

function parseEmoji(value) {
  if (!value) return undefined;
  const input = String(value).trim();
  const bracketed = input.match(/^<(a)?:([^:]+):(\d{17,20})>$/);
  const shorthand = input.match(/^:([^:]+):(\d{17,20})$/);
  const match = bracketed || shorthand;
  if (!match) return input;

  if (bracketed) {
    return { animated: Boolean(bracketed[1]), name: bracketed[2], id: bracketed[3] };
  }
  return { name: shorthand[1], id: shorthand[2] };
}

function createV2Container(accentColor) {
  return new ContainerBuilder().setAccentColor(parseColor(accentColor));
}

function createV2Text(content) {
  return new TextDisplayBuilder().setContent(content);
}

function createV2Separator() {
  return new SeparatorBuilder();
}

module.exports = {
  MessageFlags,
  createV2Container,
  createV2Separator,
  createV2Text,
  parseColor,
  parseEmoji,
};
