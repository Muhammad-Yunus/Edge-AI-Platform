import { relations } from 'drizzle-orm';
import { users, organizations, organizationMembers } from './auth.ts';
import {
  deviceProfiles,
  releases,
  devices,
  deviceServices,
  envVariables,
} from './fleet.ts';
import { telemetryRecords, deviceLogs, deviceCommands } from './telemetry.ts';
import { mediaFrames, storageObjects, notifications } from './media.ts';

export const usersRelations = relations(users, ({ many }) => ({
  ownedOrganizations: many(organizations),
  memberships: many(organizationMembers),
}));

export const organizationsRelations = relations(organizations, ({ one, many }) => ({
  owner: one(users, {
    fields: [organizations.ownerId],
    references: [users.id],
  }),
  members: many(organizationMembers),
  deviceProfiles: many(deviceProfiles),
  devices: many(devices),
  releases: many(releases),
  envVariables: many(envVariables),
  storageObjects: many(storageObjects),
  notifications: many(notifications),
}));

export const organizationMembersRelations = relations(organizationMembers, ({ one }) => ({
  organization: one(organizations, {
    fields: [organizationMembers.orgId],
    references: [organizations.id],
  }),
  user: one(users, {
    fields: [organizationMembers.userId],
    references: [users.id],
  }),
}));

export const deviceProfilesRelations = relations(deviceProfiles, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [deviceProfiles.orgId],
    references: [organizations.id],
  }),
  devices: many(devices),
  releases: many(releases),
  envVariables: many(envVariables),
}));

export const releasesRelations = relations(releases, ({ one }) => ({
  organization: one(organizations, {
    fields: [releases.orgId],
    references: [organizations.id],
  }),
  profile: one(deviceProfiles, {
    fields: [releases.profileId],
    references: [deviceProfiles.id],
  }),
  creator: one(users, {
    fields: [releases.createdBy],
    references: [users.id],
  }),
}));

export const devicesRelations = relations(devices, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [devices.orgId],
    references: [organizations.id],
  }),
  profile: one(deviceProfiles, {
    fields: [devices.profileId],
    references: [deviceProfiles.id],
  }),
  services: many(deviceServices),
  envVariables: many(envVariables),
  telemetryRecords: many(telemetryRecords),
  logs: many(deviceLogs),
  commands: many(deviceCommands),
  mediaFrames: many(mediaFrames),
  notifications: many(notifications),
}));

export const deviceServicesRelations = relations(deviceServices, ({ one }) => ({
  device: one(devices, {
    fields: [deviceServices.deviceId],
    references: [devices.id],
  }),
}));

export const envVariablesRelations = relations(envVariables, ({ one }) => ({
  organization: one(organizations, {
    fields: [envVariables.orgId],
    references: [organizations.id],
  }),
  profile: one(deviceProfiles, {
    fields: [envVariables.profileId],
    references: [deviceProfiles.id],
  }),
  device: one(devices, {
    fields: [envVariables.deviceId],
    references: [devices.id],
  }),
}));

export const telemetryRecordsRelations = relations(telemetryRecords, ({ one }) => ({
  organization: one(organizations, {
    fields: [telemetryRecords.orgId],
    references: [organizations.id],
  }),
  profile: one(deviceProfiles, {
    fields: [telemetryRecords.profileId],
    references: [deviceProfiles.id],
  }),
  device: one(devices, {
    fields: [telemetryRecords.deviceId],
    references: [devices.id],
  }),
}));

export const deviceLogsRelations = relations(deviceLogs, ({ one }) => ({
  organization: one(organizations, {
    fields: [deviceLogs.orgId],
    references: [organizations.id],
  }),
  device: one(devices, {
    fields: [deviceLogs.deviceId],
    references: [devices.id],
  }),
}));

export const deviceCommandsRelations = relations(deviceCommands, ({ one }) => ({
  organization: one(organizations, {
    fields: [deviceCommands.orgId],
    references: [organizations.id],
  }),
  device: one(devices, {
    fields: [deviceCommands.deviceId],
    references: [devices.id],
  }),
  issuer: one(users, {
    fields: [deviceCommands.issuedBy],
    references: [users.id],
  }),
}));

export const mediaFramesRelations = relations(mediaFrames, ({ one }) => ({
  organization: one(organizations, {
    fields: [mediaFrames.orgId],
    references: [organizations.id],
  }),
  profile: one(deviceProfiles, {
    fields: [mediaFrames.profileId],
    references: [deviceProfiles.id],
  }),
  device: one(devices, {
    fields: [mediaFrames.deviceId],
    references: [devices.id],
  }),
}));

export const storageObjectsRelations = relations(storageObjects, ({ one }) => ({
  organization: one(organizations, {
    fields: [storageObjects.orgId],
    references: [organizations.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  organization: one(organizations, {
    fields: [notifications.orgId],
    references: [organizations.id],
  }),
  device: one(devices, {
    fields: [notifications.deviceId],
    references: [devices.id],
  }),
}));
