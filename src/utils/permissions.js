const { PermissionFlagsBits } = require('discord.js');
const { roles } = require('../config/channels');

/**
 * Verifica se o membro do Discord possui permissão administrativa ou cargo de Staff/Liderança.
 */
function isStaffMember(member) {
  if (!member) return false;
  if (member.permissions && member.permissions.has(PermissionFlagsBits.Administrator)) return true;
  if (member.permissions && member.permissions.has(PermissionFlagsBits.ManageGuild)) return true;
  if (member.roles && member.roles.cache) {
    return member.roles.cache.has(roles.staff) ||
           member.roles.cache.has(roles.lider) ||
           member.roles.cache.has(roles.admGuerra);
  }
  return false;
}

module.exports = { isStaffMember };
