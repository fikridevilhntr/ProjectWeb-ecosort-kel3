<?php
/**
 * ECOSORT - KETERANGAN FILE DEPENDENSI
 * Peran file: File internal Composer untuk registrasi autoload, pemetaan kelas/namespace, dan metadata paket.
 * Peran folder: File PHP autoload Composer: memetakan namespace/class, memuat dependensi, dan memeriksa paket terpasang.
 * Catatan: file ini bagian dari dependensi pihak ketiga/Composer. Komentar dokumentasi ditambahkan tanpa mengubah implementasi pustaka.
 */
 return array(
    'root' => array(
        'name' => '__root__',
        'pretty_version' => '1.0.0+no-version-set',
        'version' => '1.0.0.0',
        'reference' => null,
        'type' => 'library',
        'install_path' => __DIR__ . '/../../',
        'aliases' => array(),
        'dev' => true,
    ),
    'versions' => array(
        '__root__' => array(
            'pretty_version' => '1.0.0+no-version-set',
            'version' => '1.0.0.0',
            'reference' => null,
            'type' => 'library',
            'install_path' => __DIR__ . '/../../',
            'aliases' => array(),
            'dev_requirement' => false,
        ),
        'phpmailer/phpmailer' => array(
            'pretty_version' => 'v7.2.0',
            'version' => '7.2.0.0',
            'reference' => 'f5eb50148734d03bbbb81825c722c1889636d51a',
            'type' => 'library',
            'install_path' => __DIR__ . '/../phpmailer/phpmailer',
            'aliases' => array(),
            'dev_requirement' => false,
        ),
    ),
);
