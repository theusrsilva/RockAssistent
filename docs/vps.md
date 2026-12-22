# RockAssistent online: passo a passo da VPS

Põe o RockAssistent em `https://rockassistent.matheusrocha.tech`, com o login do Amigues. Faça uma vez; depois, cada tag `v*`
atualiza a VPS sozinha.

Antes de começar: a VPS já roda o Amigues em `/opt/amigues`, com Docker e CloudPanel, e o PR do Amigues com o módulo
RockAssistent já está na `main` dele. Reserve uns 2 GB de disco.

Você vai criar **dois segredos diferentes**. Não mande nenhum deles por mensagem nem ponha no GitHub.

| Segredo | Fica em |
| --- | --- |
| `GATE_SECRET` | `/opt/rockassistent/.env` e no vhost (1 vez) |
| `ROCK_ASSISTENT_GATE_TOKEN` | `/opt/amigues/src/.env` e no vhost (2 vezes) |

## 1. Endereço (DNS)

Onde o domínio `matheusrocha.tech` é administrado, crie um registro **A** com nome `rockassistent` e o IP da VPS, igual ao que
já existe para `amigues`.

## 2. Pasta e segredo do RockAssistent

Entre na VPS com o **mesmo usuário que o GitHub usa** no deploy do Amigues (o do segredo `VPS_USER`). Ele precisa poder usar
o Docker. Crie a pasta:

```bash
sudo mkdir -p /opt/rockassistent && sudo chown "$USER" /opt/rockassistent && chmod 700 /opt/rockassistent
```

Crie o arquivo com o segredo:

```bash
(umask 077; echo "GATE_SECRET=$(openssl rand -hex 32)" > /opt/rockassistent/.env)
```

Veja o valor, para colar no vhost daqui a pouco:

```bash
cat /opt/rockassistent/.env
```

## 3. Segredo do Amigues

Gere o outro valor:

```bash
openssl rand -hex 32
```

Abra `/opt/amigues/src/.env` e acrescente, com o valor gerado:

```
ROCK_ASSISTENT_URL=https://rockassistent.matheusrocha.tech
ROCK_ASSISTENT_GATE_TOKEN=valor-gerado
```

Reinicie o Amigues para ele ler:

```bash
cd /opt/amigues && docker compose -f docker-compose.prod.yml up -d --force-recreate app
```

## 4. Site no CloudPanel

1. **Sites → Add Site → Create a Reverse Proxy.** Domínio `rockassistent.matheusrocha.tech`, URL `http://127.0.0.1:8338`.
2. No site novo, **SSL/TLS → Actions → New Let's Encrypt Certificate**.
3. Aba **Vhost**: apague o que está lá e cole o arquivo `docker/nginx/rock-assistent.cloudpanel.conf.example` do Amigues.
   Troque `COLE_AQUI_O_ROCK_ASSISTENT_GATE_TOKEN` (2 lugares) e `COLE_AQUI_O_GATE_SECRET` (1 lugar) e salve.

Até a primeira versão subir, o endereço mostra erro 502. É o esperado.

## 5. Segredos no GitHub

No repositório **RockAssistent**: **Settings → Secrets and variables → Actions → New repository secret**.

| Nome | Valor |
| --- | --- |
| `VPS_HOST` | o mesmo do Amigues |
| `VPS_USER` | o mesmo do Amigues |
| `VPS_SSH_KEY` | a chave privada, a mesma do Amigues |
| `VPS_KNOWN_HOSTS` | recomendado: a saída do comando abaixo. Garante que o GitHub está falando com a sua VPS |
| `VPS_PORT` | só se o SSH não usar a porta 22 |

O GitHub não mostra o valor de um segredo já salvo: se não tiver mais a chave, crie outra e ponha nos dois repositórios. Para
o `VPS_KNOWN_HOSTS`, rode dentro da própria VPS, trocando `IP_DA_VPS` pelo mesmo valor do `VPS_HOST`:

```bash
sed "s/^/IP_DA_VPS /" /etc/ssh/ssh_host_ed25519_key.pub
```

Com outra porta, o começo da linha é `[IP_DA_VPS]:PORTA`.

## 6. Primeira versão

Crie a tag como sempre (`make tag`). Depois do Release, o job **deploy-online** manda a versão para a VPS. Pré-lançamento
não atualiza.

## 7. Liberar as pessoas

No Amigues, **Administração → Permissões**, marque **RockAssistent** em quem pode usar. Administrador já pode.

## 8. Conferir

Sem login, a resposta esperada é `401`:

```bash
curl -i https://rockassistent.matheusrocha.tech/api/hunts
```

Depois abra o endereço no celular, entre, e no app do PC vá em **Configurações → Sincronização → Conectar**.

## No dia a dia

- **Cópias dos dados:** cada atualização guarda uma em `/opt/rockassistent/backups` (as 10 últimas). Elas ficam na mesma VPS:
  copie a pasta para outro lugar de vez em quando.
- **A versão nova não respondeu:** o `deploy.sh` volta sozinho à anterior, com os dados de antes, e o job fica vermelho. O
  Release não é afetado.
- **Ver o que está acontecendo:**

```bash
cd /opt/rockassistent && docker compose ps && docker compose logs --tail 100
```

- **Desligar a versão online** (os dados ficam no volume `rockassistent-data`):

```bash
cd /opt/rockassistent && docker compose down
```

## Se algo der errado

| O que aparece | O que é |
| --- | --- |
| 502 | o container não está no ar: veja os registros acima |
| 500 em tudo | o Amigues não respondeu: confira o container `amigues-app` |
| Entra e volta para "Entrar" | falta a permissão, ou o `ROCK_ASSISTENT_GATE_TOKEN` do vhost é diferente do `.env` do Amigues |
| `unauthorized` | o `GATE_SECRET` do vhost é diferente do `/opt/rockassistent/.env` |
| Aviso "faltam os segredos" no job | passo 5 |
| "Instale antes" no job | passo 2, ou a pasta é de outro usuário |
