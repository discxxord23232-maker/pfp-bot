require("dotenv").config();

const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChatInputCommandInteraction,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
} = require("discord.js");
const { createCanvas, loadImage } = require("@napi-rs/canvas");

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;

if (!DISCORD_TOKEN || !CLIENT_ID) {
  console.error(
    "Variables manquantes. Verifie DISCORD_TOKEN et CLIENT_ID dans le fichier .env."
  );
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
  ],
});

const proposalStore = new Map();
const PROPOSAL_TTL_MS = 24 * 60 * 60 * 1000;
const BUTTON_CUSTOM_ID = "profile_preview_test";
const DISCORD_ACCENT = "#5865f2";

const slashCommands = [
  new SlashCommandBuilder()
    .setName("setprofiltest")
    .setDescription("Propose une image de profil ou de banniere a tester.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addAttachmentOption((option) =>
      option
        .setName("image")
        .setDescription("Image a proposer")
        .setRequired(true)
    )
    .addStringOption((option) =>
      option
        .setName("type")
        .setDescription("Type de preview")
        .setRequired(true)
        .addChoices(
          { name: "pp", value: "pp" },
          { name: "banniere", value: "banniere" }
        )
    )
    .toJSON(),
  new SlashCommandBuilder()
    .setName("setpack")
    .setDescription("Propose un pack complet avec photo de profil et banniere.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addAttachmentOption((option) =>
      option
        .setName("pp")
        .setDescription("Image de photo de profil a proposer")
        .setRequired(true)
    )
    .addAttachmentOption((option) =>
      option
        .setName("banniere")
        .setDescription("Image de banniere a proposer")
        .setRequired(true)
    )
    .toJSON(),
];

async function registerSlashCommands() {
  const rest = new REST({ version: "10" }).setToken(DISCORD_TOKEN);
  const route = GUILD_ID
    ? Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID)
    : Routes.applicationCommands(CLIENT_ID);

  await rest.put(route, { body: slashCommands });

  console.log(
    GUILD_ID
      ? `Slash commands enregistrees sur le serveur ${GUILD_ID}.`
      : "Slash commands enregistrees globalement."
  );
}

function truncateText(text, maxLength) {
  return text.length <= maxLength ? text : `${text.slice(0, maxLength - 1)}...`;
}

async function safeLoadImage(url, label) {
  try {
    return await loadImage(url);
  } catch {
    throw new Error(`Impossible de charger ${label}.`);
  }
}

function roundedRectPath(ctx, x, y, width, height, radius) {
  const safeRadius = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + safeRadius, y);
  ctx.lineTo(x + width - safeRadius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + safeRadius);
  ctx.lineTo(x + width, y + height - safeRadius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - safeRadius, y + height);
  ctx.lineTo(x + safeRadius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - safeRadius);
  ctx.lineTo(x, y + safeRadius);
  ctx.quadraticCurveTo(x, y, x + safeRadius, y);
  ctx.closePath();
}

function drawCoverImage(ctx, image, x, y, width, height, radius = 0) {
  const imageRatio = image.width / image.height;
  const boxRatio = width / height;

  let sourceWidth = image.width;
  let sourceHeight = image.height;
  let sourceX = 0;
  let sourceY = 0;

  if (imageRatio > boxRatio) {
    sourceWidth = image.height * boxRatio;
    sourceX = (image.width - sourceWidth) / 2;
  } else {
    sourceHeight = image.width / boxRatio;
    sourceY = (image.height - sourceHeight) / 2;
  }

  ctx.save();
  if (radius > 0) {
    roundedRectPath(ctx, x, y, width, height, radius);
    ctx.clip();
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    image,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    x,
    y,
    width,
    height
  );
  ctx.restore();
}

function drawCircularImage(ctx, image, x, y, size) {
  const sourceSize = Math.min(image.width, image.height);
  const sourceX = (image.width - sourceSize) / 2;
  const sourceY = (image.height - sourceSize) / 2;

  ctx.save();
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(
    image,
    sourceX,
    sourceY,
    sourceSize,
    sourceSize,
    x,
    y,
    size,
    size
  );
  ctx.restore();
}

function fillCenteredText(ctx, text, x, y, maxWidth) {
  const metrics = ctx.measureText(text);
  ctx.fillText(text, x + (maxWidth - metrics.width) / 2, y);
}

function formatJoinDate(date) {
  if (!date) {
    return "Date indisponible";
  }

  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function drawButton(ctx, x, y, width, height, label, filled = true) {
  roundedRectPath(ctx, x, y, width, height, 10);
  ctx.fillStyle = filled ? "#4e5058" : "#2b2d31";
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 16px sans-serif";
  fillCenteredText(ctx, label, x, y + 23, width);
}

function drawIconButton(ctx, x, y, size, glyph) {
  roundedRectPath(ctx, x, y, size, size, 10);
  ctx.fillStyle = "#2b2d31";
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 17px sans-serif";
  fillCenteredText(ctx, glyph, x, y + 23, size);
}

async function buildProfilePreview(user, proposal, member) {
  const canvas = createCanvas(520, 790);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  const username =
    member?.displayName || user.globalName || user.username || "Utilisateur";
  const subtitle = [user.username, member?.nickname].filter(Boolean).join(" - ");
  const joinedDate = formatJoinDate(member?.joinedAt);
  const isPack = proposal.type === "pack";
  const avatarUrl = user.displayAvatarURL({
    extension: "png",
    size: 1024,
    forceStatic: true,
  });

  const baseAvatar = await safeLoadImage(avatarUrl, "l'avatar de l'utilisateur");
  const proposalAvatar = proposal.avatarUrl
    ? await safeLoadImage(proposal.avatarUrl, "la photo de profil proposee")
    : null;
  const proposalBanner = proposal.bannerUrl
    ? await safeLoadImage(proposal.bannerUrl, "la banniere proposee")
    : null;
  const proposalImage = proposal.imageUrl
    ? await safeLoadImage(proposal.imageUrl, "l'image proposee")
    : null;

  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.45)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 8;
  roundedRectPath(ctx, 30, 28, 460, 744, 18);
  ctx.fillStyle = "#000000";
  ctx.fill();
  ctx.restore();

  roundedRectPath(ctx, 30, 28, 460, 744, 18);
  ctx.fillStyle = "#000000";
  ctx.fill();

  roundedRectPath(ctx, 30, 28, 460, 744, 16);
  ctx.fillStyle = "#050505";
  ctx.fill();

  const headerGradient = ctx.createLinearGradient(30, 28, 490, 140);
  headerGradient.addColorStop(0, "#1c1d22");
  headerGradient.addColorStop(1, "#131417");
  ctx.save();
  roundedRectPath(ctx, 30, 28, 460, 108, 16);
  ctx.clip();
  ctx.fillStyle = headerGradient;
  ctx.fillRect(30, 28, 460, 108);
  ctx.restore();

  if (proposal.type === "banniere" || isPack) {
    drawCoverImage(
      ctx,
      isPack ? proposalBanner : proposalImage,
      30,
      28,
      460,
      108,
      16
    );
    ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
    ctx.fillRect(30, 28, 460, 108);
  }

  ctx.fillStyle = "#0a0a0a";
  ctx.fillRect(30, 165, 460, 1);

  const avatarToDraw =
    proposal.type === "pp" || isPack ? (isPack ? proposalAvatar : proposalImage) : baseAvatar;
  ctx.fillStyle = "#000000";
  ctx.beginPath();
  ctx.arc(113, 158, 57, 0, Math.PI * 2);
  ctx.fill();
  drawCircularImage(ctx, avatarToDraw, 56, 101, 114);

  ctx.lineWidth = 7;
  ctx.strokeStyle = "#000000";
  ctx.beginPath();
  ctx.arc(113, 158, 60, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(168, 204, 15, 0, Math.PI * 2);
  ctx.fillStyle = "#f23f42";
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#000000";
  ctx.stroke();
  ctx.fillStyle = "#000000";
  ctx.fillRect(160, 201, 16, 5);

  ctx.fillStyle = "#e3e5e8";
  ctx.font = "32px serif";
  ctx.fillText(truncateText(username, 18), 68, 280);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 14px sans-serif";
  ctx.fillText(truncateText(subtitle || user.username, 34), 68, 310);

  drawButton(ctx, 68, 350, 167, 31, "Envoyer un message");
  drawIconButton(ctx, 243, 350, 33, "i");
  drawIconButton(ctx, 284, 350, 33, "...");

  ctx.fillStyle = "#f2f3f5";
  ctx.font = "bold 12px sans-serif";
  ctx.fillText("Membre depuis", 68, 417);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 15px sans-serif";
  ctx.fillText(joinedDate, 68, 440);

  ctx.fillStyle = "#f2f3f5";
  ctx.font = "bold 12px sans-serif";
  ctx.fillText("Note (seulement visible par toi)", 68, 481);

  ctx.fillStyle = "#b5bac1";
  ctx.font = "15px sans-serif";
  ctx.fillText("Clique pour ajouter une note", 68, 505);

  return canvas.encode("png");
}

async function handleSlashCommand(interaction) {
  if (!(interaction instanceof ChatInputCommandInteraction)) {
    return;
  }

  if (!["setprofiltest", "setpack"].includes(interaction.commandName)) {
    return;
  }

  let proposalData;
  let embed;

  if (interaction.commandName === "setpack") {
    const pp = interaction.options.getAttachment("pp", true);
    const banniere = interaction.options.getAttachment("banniere", true);

    if (!pp.contentType || !pp.contentType.startsWith("image/")) {
      await interaction.reply({
        content: "La photo de profil fournie doit etre une image valide.",
        ephemeral: true,
      });
      return;
    }

    if (!banniere.contentType || !banniere.contentType.startsWith("image/")) {
      await interaction.reply({
        content: "La banniere fournie doit etre une image valide.",
        ephemeral: true,
      });
      return;
    }

    proposalData = {
      type: "pack",
      avatarUrl: pp.url,
      bannerUrl: banniere.url,
      authorId: interaction.user.id,
      createdAt: Date.now(),
    };

    embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setAuthor({
        name: "Pack profil propose",
        iconURL: interaction.user.displayAvatarURL({
          extension: "png",
          forceStatic: true,
        }),
      })
      .setTitle("Preview PP + Banniere")
      .setDescription(
        [
          "`PP` et `banniere` seront appliquees ensemble sur ton apercu.",
          "",
          "[Voir la photo de profil](" + pp.url + ")",
        ].join("\n")
      )
      .setImage(banniere.url)
      .setThumbnail(pp.url)
      .addFields(
        {
          name: "Contenu",
          value: "Photo de profil + banniere",
          inline: true,
        },
        {
          name: "Action",
          value: "Clique sur `Tester`",
          inline: true,
        }
      )
      .setFooter({
        text: `Propose par ${interaction.user.username}`,
        iconURL: interaction.user.displayAvatarURL({
          extension: "png",
          forceStatic: true,
        }),
      })
      .setTimestamp();
  } else {
    const image = interaction.options.getAttachment("image", true);
    const type = interaction.options.getString("type", true);

    if (!image.contentType || !image.contentType.startsWith("image/")) {
      await interaction.reply({
        content: "Le fichier fourni doit etre une image valide.",
        ephemeral: true,
      });
      return;
    }

    proposalData = {
      imageUrl: image.url,
      type,
      authorId: interaction.user.id,
      createdAt: Date.now(),
    };

    embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setAuthor({
        name: "Profil propose",
        iconURL: interaction.user.displayAvatarURL({
          extension: "png",
          forceStatic: true,
        }),
      })
      .setTitle(type === "pp" ? "Preview Photo de profil" : "Preview Banniere")
      .setDescription(
        [
          `\`${type === "pp" ? "PP" : "BANNIERE"}\` sera appliquee sur ton apercu.`,
          "",
          `[Voir l'image](${image.url})`,
        ].join("\n")
      )
      .setImage(image.url)
      .addFields(
        {
          name: "Contenu",
          value: type === "pp" ? "Photo de profil" : "Banniere",
          inline: true,
        },
        {
          name: "Action",
          value: "Clique sur `Tester`",
          inline: true,
        }
      )
      .setFooter({
        text: `Propose par ${interaction.user.username}`,
        iconURL: interaction.user.displayAvatarURL({
          extension: "png",
          forceStatic: true,
        }),
      })
      .setTimestamp();
  }

  const button = new ButtonBuilder()
    .setCustomId(BUTTON_CUSTOM_ID)
    .setLabel("Tester")
    .setStyle(ButtonStyle.Primary);

  const row = new ActionRowBuilder().addComponents(button);

  await interaction.reply({
    embeds: [embed],
    components: [row],
  });

  const sentMessage = await interaction.fetchReply();
  proposalStore.set(sentMessage.id, proposalData);
}

async function handleButtonInteraction(interaction) {
  if (interaction.customId !== BUTTON_CUSTOM_ID) {
    return;
  }

  const proposal = proposalStore.get(interaction.message.id);

  if (!proposal) {
    await interaction.reply({
      content:
        "Les donnees liees a cette proposition sont introuvables. Relance la commande pour recreer le message.",
      ephemeral: true,
    });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  try {
    const member = interaction.guild
      ? await interaction.guild.members.fetch(interaction.user.id)
      : interaction.member;

    const previewBuffer = await buildProfilePreview(
      interaction.user,
      proposal,
      member
    );

    const attachment = new AttachmentBuilder(previewBuffer, {
      name: `preview-${proposal.type}-${interaction.user.id}.png`,
    });

    await interaction.editReply({
      content:
        proposal.type === "pack"
          ? "Voici ton apercu avec la photo de profil et la banniere."
          : `Voici ton apercu ${proposal.type === "pp" ? "photo de profil" : "banniere"}.`,
      files: [attachment],
    });
  } catch (error) {
    console.error("Erreur lors de la generation de la preview :", error);
    await interaction.editReply({
      content:
        "Impossible de generer la preview. Verifie que les images sont valides et accessibles.",
    });
  }
}

setInterval(() => {
  const now = Date.now();

  for (const [messageId, proposal] of proposalStore.entries()) {
    if (now - proposal.createdAt > PROPOSAL_TTL_MS) {
      proposalStore.delete(messageId);
    }
  }
}, 60 * 60 * 1000).unref();

client.once(Events.ClientReady, (readyClient) => {
  console.log(`Connecte en tant que ${readyClient.user.tag}.`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isChatInputCommand()) {
      await handleSlashCommand(interaction);
      return;
    }

    if (interaction.isButton()) {
      await handleButtonInteraction(interaction);
    }
  } catch (error) {
    console.error("Erreur d'interaction :", error);

    const payload = {
      content: "Une erreur est survenue pendant le traitement de l'interaction.",
      ephemeral: true,
    };

    if (interaction.isRepliable()) {
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp(payload).catch(() => null);
      } else {
        await interaction.reply(payload).catch(() => null);
      }
    }
  }
});

process.on("unhandledRejection", (error) => {
  console.error("Promesse non geree :", error);
});

process.on("uncaughtException", (error) => {
  console.error("Exception non geree :", error);
});

(async () => {
  try {
    await registerSlashCommands();
    await client.login(DISCORD_TOKEN);
  } catch (error) {
    console.error("Impossible de demarrer le bot :", error);
    process.exit(1);
  }
})();
