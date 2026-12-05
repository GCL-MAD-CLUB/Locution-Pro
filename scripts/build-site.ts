import { copyFile, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { checkSite, siteFiles } from "./check-site.ts";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

interface BuildSiteOptions {
  root?: string;
  siteUrl?: string;
}

export function normalizeSiteUrl(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  const url = new URL(value.trim());
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("SITE_URL must be an HTTPS origin, for example https://www.example.com");
  }
  return url.origin;
}

const plainText = (html: string): string =>
  html
    .replace(/<[^>]+>/gu, "")
    .replace(/\s+/gu, " ")
    .replace(/&lt;/gu, "<")
    .replace(/&gt;/gu, ">")
    .replace(/&quot;/gu, '"')
    .replace(/&amp;/gu, "&")
    .trim();

/** Reads the visible FAQ so its structured data never drifts from the page. */
export function faqEntries(html: string): { question: string; answer: string }[] {
  const section = html.match(/<section\b[^>]*\bclass="faq-section[\s\S]*?<\/section>/u)?.[0] ?? "";
  return [...section.matchAll(/<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>/gu)].map(
    ([, question, answer]) => ({ question: plainText(question), answer: plainText(answer) }),
  );
}

export function structuredData(origin: string, html: string): string {
  const home = `${origin}/`;
  const repository = "https://github.com/GCL-MAD-CLUB/Locution-Pro";
  const guide = "https://helpx.locution.dpdns.org/";
  const image = `${origin}/assets/locution-app-workspace-light.webp`;
  const description =
    "Locution Pro 是面向视频创作者的免费开源桌面软件，在本机完成视频素材管理、分镜拆分、镜头检索、关键字标注与片段导出。";
  const graph: Record<string, unknown>[] = [
    {
      "@type": "WebSite",
      "@id": `${home}#website`,
      url: home,
      name: "Locution Pro",
      alternateName: ["Locution", "Locution Pro 官网"],
      description,
      inLanguage: "zh-CN",
      publisher: { "@id": `${home}#organization` },
    },
    {
      "@type": "Organization",
      "@id": `${home}#organization`,
      name: "Locution Pro 团队",
      url: home,
      logo: {
        "@type": "ImageObject",
        url: `${origin}/assets/locution-icon.png`,
        width: 256,
        height: 256,
      },
      sameAs: [repository],
    },
    {
      "@type": "WebPage",
      "@id": `${home}#webpage`,
      url: home,
      name: "Locution Pro — 免费开源的视频素材管理与镜头检索软件",
      description,
      inLanguage: "zh-CN",
      isPartOf: { "@id": `${home}#website` },
      about: { "@id": `${home}#software` },
      mainEntity: { "@id": `${home}#software` },
      primaryImageOfPage: { "@id": `${home}#screenshot` },
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${home}#software`,
      name: "Locution Pro",
      alternateName: "Locution",
      description: `${description}支持按画面描述（需安装可选语义检索组件）和字幕对白查找镜头，媒体分析与导出均在本机完成，素材不上传云端。`,
      url: home,
      applicationCategory: "MultimediaApplication",
      applicationSubCategory: "视频素材管理与镜头检索",
      operatingSystem: "Windows 10, Windows 11, macOS 13+ (Apple 芯片)",
      processorRequirements: "Windows：64 位；macOS：Apple 芯片",
      inLanguage: "zh-CN",
      isAccessibleForFree: true,
      license: "https://www.apache.org/licenses/LICENSE-2.0",
      downloadUrl: [`${origin}/api/download`, `${origin}/api/download?platform=macos`],
      installUrl: `${home}#download`,
      softwareHelp: { "@type": "CreativeWork", url: guide, name: "Locution Pro 用户指南" },
      releaseNotes: `${repository}/blob/main/CHANGELOG.md`,
      image: { "@id": `${home}#screenshot` },
      screenshot: {
        "@type": "ImageObject",
        "@id": `${home}#screenshot`,
        url: image,
        contentUrl: image,
        width: 3120,
        height: 1940,
        caption: "Locution Pro 编辑工作区，包含素材、源监视器与分镜面板",
      },
      featureList: [
        "浏览本地文件夹，统一管理视频、音频与图像素材",
        "长视频自动拆分分镜，画面与切点一起审看",
        "为镜头添加关键字，快速再次查找",
        "按画面描述语义检索镜头（可选组件）",
        "按字幕对白查找画面",
        "核对入点与出点，独立导出或合并导出片段",
        "使用 .lcp 项目保存整理结果，支持自动保存",
        "媒体分析、镜头检测、语义检索与导出均在本机完成",
      ],
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "CNY",
        availability: "https://schema.org/InStock",
        url: `${home}#download`,
      },
      author: { "@id": `${home}#organization` },
      publisher: { "@id": `${home}#organization` },
    },
    {
      "@type": "SoftwareSourceCode",
      "@id": `${home}#source`,
      name: "Locution Pro 源代码",
      codeRepository: repository,
      license: "https://www.apache.org/licenses/LICENSE-2.0",
      targetProduct: { "@id": `${home}#software` },
      author: { "@id": `${home}#organization` },
    },
  ];
  const faq = faqEntries(html);
  if (faq.length) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${home}#faq`,
      inLanguage: "zh-CN",
      isPartOf: { "@id": `${home}#webpage` },
      mainEntity: faq.map(({ question, answer }) => ({
        "@type": "Question",
        name: question,
        acceptedAnswer: { "@type": "Answer", text: answer },
      })),
    });
  }
  // Escape "<" so the JSON can never close the surrounding script element.
  const json = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }, null, 2)
    .replace(/</gu, "\\u003c")
    .replace(/^/gmu, "    ");
  return `    <script type="application/ld+json">\n${json}\n    </script>\n`;
}

export async function buildSite({
  root = repositoryRoot,
  siteUrl = process.env.SITE_URL || "https://locution.dpdns.org",
}: BuildSiteOptions = {}): Promise<string> {
  const origin = normalizeSiteUrl(siteUrl);
  const source = path.join(root, "site");
  const errors = await checkSite(source);
  if (errors.length) throw new Error(`Site check failed:\n${errors.join("\n")}`);

  const output = path.resolve(root, "dist", "site");
  const staging = path.resolve(root, "dist", "site-staging");
  // Never clean the desktop app's dist/ or another checkout's output.
  for (const directory of [output, staging]) {
    if (path.dirname(directory) !== path.resolve(root, "dist")) {
      throw new Error(`Refusing to replace unexpected output directory: ${directory}`);
    }
  }
  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true });
  try {
    for (const file of await siteFiles(source)) {
      const target = path.join(staging, file.replace(/\.ts$/u, ".js"));
      await mkdir(path.dirname(target), { recursive: true });
      const input = path.join(source, file);
      if (file.endsWith(".ts")) {
        const result = ts.transpileModule(await readFile(input, "utf8"), {
          fileName: file,
          compilerOptions: {
            target: ts.ScriptTarget.ES2022,
            module: ts.ModuleKind.ESNext,
            rewriteRelativeImportExtensions: true,
          },
          reportDiagnostics: true,
        });
        const error = result.diagnostics?.find(
          (item) => item.category === ts.DiagnosticCategory.Error,
        );
        if (error)
          throw new Error(`${file}: ${ts.flattenDiagnosticMessageText(error.messageText, "\n")}`);
        await writeFile(target, result.outputText);
      } else if (file.endsWith(".html")) {
        await writeFile(
          target,
          (await readFile(input, "utf8")).replace(/(<script\b[^>]*\bsrc="[^"]+)\.ts"/gu, '$1.js"'),
        );
      } else {
        await copyFile(input, target);
      }
    }
    if (origin) {
      const indexPath = path.join(staging, "index.html");
      const source = await readFile(indexPath, "utf8");
      const html = source
        .replaceAll(
          'content="./assets/locution-app-workspace-light.webp"',
          `content="${origin}/assets/locution-app-workspace-light.webp"`,
        )
        .replace(
          "  </head>",
          `    <link rel="canonical" href="${origin}/" />\n    <link rel="alternate" hreflang="zh-CN" href="${origin}/" />\n    <link rel="alternate" hreflang="x-default" href="${origin}/" />\n    <meta property="og:url" content="${origin}/" />\n${structuredData(origin, source)}  </head>`,
        );
      await writeFile(indexPath, html);
      await writeFile(
        path.join(staging, "robots.txt"),
        `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`,
      );
      const lastModified = new Date().toISOString().slice(0, 10);
      await writeFile(
        path.join(staging, "sitemap.xml"),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n  <url>\n    <loc>${origin}/</loc>\n    <lastmod>${lastModified}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n    <image:image><image:loc>${origin}/assets/locution-app-workspace-light.webp</image:loc></image:image>\n  </url>\n</urlset>\n`,
      );
    }
    const outputErrors = await checkSite(staging, true);
    if (outputErrors.length)
      throw new Error(`Built site check failed:\n${outputErrors.join("\n")}`);
    await rm(output, { recursive: true, force: true });
    await rename(staging, output);
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  return output;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(`Site ready: ${await buildSite()}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
