const { handleMemberCommand } = require('./commands/memberCommands');
const { handlePresenceCommand } = require('./commands/presenceCommands');
const { handleAuctionCommand } = require('./commands/auctionCommands');
const { handleStaffCommand } = require('./commands/staffCommands');

const COMMAND_HANDLERS = [
  handleMemberCommand,
  handlePresenceCommand,
  handleAuctionCommand,
  handleStaffCommand
];

async function handleSlashCommand(interaction) {
  for (const handler of COMMAND_HANDLERS) {
    const handled = await handler(interaction);
    if (handled) return;
  }
}

module.exports = { handleSlashCommand };
