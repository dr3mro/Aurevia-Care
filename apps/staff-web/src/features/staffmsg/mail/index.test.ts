import { describe, expect, expectTypeOf, it } from 'vitest';
import * as mail from './index';
import { MailPage } from './MailPage';
import { MailScreen } from './MailScreen';
import {
  confirmedRecipientValues,
  folderCount,
  folderWordKey,
  hasMailContent,
  isSelectableRecipient,
  recipientKindWordKey,
  replyAllValues,
  replyValues,
  resolveRecipientValues,
} from './domain';
import { mailKeys, mailMessages, mailText } from './labels';
import {
  createDraft,
  forwardMail,
  listFolder,
  loadMailOverview,
  narrowDraft,
  narrowMessage,
  replyAllMail,
  replyMail,
  saveDraft,
  sendDraft,
} from './api';
import { MAIL_FOLDERS, RECIPIENT_KINDS } from './types';
import type * as MailPageTypes from './MailPage';
import type * as MailScreenTypes from './MailScreen';
import type * as MailLabelTypes from './labels';
import type * as MailTypes from './types';

describe('staff messaging mail public surface', () => {
  it('exports only the public components, helpers, labels, commands and constants', () => {
    expect(Object.keys(mail).sort()).toEqual(
      [
        'MAIL_FOLDERS',
        'MailPage',
        'MailScreen',
        'RECIPIENT_KINDS',
        'confirmedRecipientValues',
        'createDraft',
        'folderCount',
        'folderWordKey',
        'forwardMail',
        'hasMailContent',
        'isSelectableRecipient',
        'listFolder',
        'loadMailOverview',
        'mailKeys',
        'mailMessages',
        'mailText',
        'narrowDraft',
        'narrowMessage',
        'recipientKindWordKey',
        'replyAllMail',
        'replyAllValues',
        'replyMail',
        'replyValues',
        'resolveRecipientValues',
        'saveDraft',
        'sendDraft',
      ].sort(),
    );
  });

  it('re-exports each runtime value from its owning module', () => {
    expect(mail.MailPage).toBe(MailPage);
    expect(mail.MailScreen).toBe(MailScreen);
    expect(mail.confirmedRecipientValues).toBe(confirmedRecipientValues);
    expect(mail.folderCount).toBe(folderCount);
    expect(mail.folderWordKey).toBe(folderWordKey);
    expect(mail.hasMailContent).toBe(hasMailContent);
    expect(mail.isSelectableRecipient).toBe(isSelectableRecipient);
    expect(mail.recipientKindWordKey).toBe(recipientKindWordKey);
    expect(mail.replyAllValues).toBe(replyAllValues);
    expect(mail.replyValues).toBe(replyValues);
    expect(mail.resolveRecipientValues).toBe(resolveRecipientValues);
    expect(mail.mailKeys).toBe(mailKeys);
    expect(mail.mailMessages).toBe(mailMessages);
    expect(mail.mailText).toBe(mailText);
    expect(mail.createDraft).toBe(createDraft);
    expect(mail.forwardMail).toBe(forwardMail);
    expect(mail.listFolder).toBe(listFolder);
    expect(mail.loadMailOverview).toBe(loadMailOverview);
    expect(mail.narrowDraft).toBe(narrowDraft);
    expect(mail.narrowMessage).toBe(narrowMessage);
    expect(mail.replyAllMail).toBe(replyAllMail);
    expect(mail.replyMail).toBe(replyMail);
    expect(mail.saveDraft).toBe(saveDraft);
    expect(mail.sendDraft).toBe(sendDraft);
    expect(mail.MAIL_FOLDERS).toBe(MAIL_FOLDERS);
    expect(mail.RECIPIENT_KINDS).toBe(RECIPIENT_KINDS);
  });

  it('preserves the public types from their owning modules', () => {
    expectTypeOf<mail.MailPageProps>().toEqualTypeOf<MailPageTypes.MailPageProps>();
    expectTypeOf<mail.MailConfirmation>().toEqualTypeOf<MailScreenTypes.MailConfirmation>();
    expectTypeOf<mail.MailScreenProps>().toEqualTypeOf<MailScreenTypes.MailScreenProps>();
    expectTypeOf<mail.MailMessageKey>().toEqualTypeOf<MailLabelTypes.MailMessageKey>();
    expectTypeOf<mail.MailFolder>().toEqualTypeOf<MailTypes.MailFolder>();
    expectTypeOf<mail.MailActor>().toEqualTypeOf<MailTypes.MailActor>();
    expectTypeOf<mail.DirectoryEntry>().toEqualTypeOf<MailTypes.DirectoryEntry>();
    expectTypeOf<mail.ComposeDraft>().toEqualTypeOf<MailTypes.ComposeDraft>();
    expectTypeOf<mail.ComposeCommand>().toEqualTypeOf<MailTypes.ComposeCommand>();
    expectTypeOf<mail.ComposeMode>().toEqualTypeOf<MailTypes.ComposeMode>();
    expectTypeOf<mail.FolderCounts>().toEqualTypeOf<MailTypes.FolderCounts>();
    expectTypeOf<mail.MailAttachmentView>().toEqualTypeOf<MailTypes.MailAttachmentView>();
    expectTypeOf<mail.MailMessageView>().toEqualTypeOf<MailTypes.MailMessageView>();
    expectTypeOf<mail.MailOverviewView>().toEqualTypeOf<MailTypes.MailOverviewView>();
    expectTypeOf<mail.RecipientKind>().toEqualTypeOf<MailTypes.RecipientKind>();
    expectTypeOf<mail.RecipientView>().toEqualTypeOf<MailTypes.RecipientView>();
    expectTypeOf<mail.WireMailComposeRequest>().toEqualTypeOf<MailTypes.WireMailComposeRequest>();
    expectTypeOf<mail.WireMailDraft>().toEqualTypeOf<MailTypes.WireMailDraft>();
    expectTypeOf<mail.WireMailRecipient>().toEqualTypeOf<MailTypes.WireMailRecipient>();
    expectTypeOf<mail.WireMailView>().toEqualTypeOf<MailTypes.WireMailView>();
  });
});
