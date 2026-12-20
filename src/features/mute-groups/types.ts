export type MuteGroupSnapshot = {
  name: string;
  active: boolean;
  channels: boolean[];
  buses: boolean[];
};

export type MuteGroupsSnapshot = {
  groups: MuteGroupSnapshot[];
};
