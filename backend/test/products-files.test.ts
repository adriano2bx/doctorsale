import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { inspectProductFile } from '../src/products.js';

const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]);

describe('PRD-05: validação de arquivos antes de persistir', () => {
  it('aceita a assinatura PNG e reduz caminho cliente ao nome-base', () => {
    const value = inspectProductFile('C:\\fakepath\\catalogo.png', PNG);
    assert.equal(value.safeName, 'catalogo.png');
    assert.equal(value.mime, 'image/png');
    assert.equal(value.fileType, 'photo');
  });

  it('aceita somente os formatos cuja assinatura reconhece', () => {
    assert.equal(inspectProductFile('synthetic.pdf', Buffer.from('%PDF-1.7')).mime, 'application/pdf');
    assert.equal(inspectProductFile('synthetic.jpg', Buffer.from([0xff, 0xd8, 0xff, 0x00])).mime, 'image/jpeg');
    assert.equal(inspectProductFile('synthetic.webp', Buffer.from('RIFF0000WEBP')).mime, 'image/webp');
    const mp4 = Buffer.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    assert.equal(inspectProductFile('synthetic.mp4', mp4).fileType, 'video');
    assert.equal(inspectProductFile('synthetic.webm', Buffer.from([0x1a, 0x45, 0xdf, 0xa3])).fileType, 'video');
    assert.equal(inspectProductFile('synthetic.pptx', Buffer.from([0x50, 0x4b, 0x03, 0x04])).fileType, 'presentation');
    assert.equal(inspectProductFile('manual.pdf', Buffer.from('%PDF-1.7')).fileType, 'manual');
  });

  it('rejeita conteúdo que não corresponde à extensão', () => {
    assert.throws(() => inspectProductFile('fake.png', Buffer.from('%PDF-1.7')), /Conteúdo não corresponde/);
    assert.throws(() => inspectProductFile('fake.exe', PNG), /Formato não suportado/);
    assert.throws(() => inspectProductFile('fake.mp4', PNG), /Conteúdo não corresponde/);
    assert.throws(() => inspectProductFile('fake.pptx', PNG), /Conteúdo não corresponde/);
  });

  it('rejeita arquivo vazio e acima de 20 MiB', () => {
    assert.throws(() => inspectProductFile('empty.pdf', Buffer.alloc(0)), /até 20 MiB/);
    assert.throws(() => inspectProductFile('large.png', Buffer.alloc(20 * 1024 * 1024 + 1)), /até 20 MiB/);
  });

  it('rejeita nome sem componente seguro', () => {
    assert.throws(() => inspectProductFile('../', PNG), /Nome de arquivo inválido/);
  });
});
